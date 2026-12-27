import {
  SETTINGS_EXPORT_FORMAT,
  SETTINGS_EXPORT_VERSION,
  defaultSettings,
  isSettingKey,
  LEGACY_MAIL_SETTINGS,
  secretKeys,
  settingDefinitions,
  settingKeys,
  validateSettingChanges,
  type SettingIssue,
  type SettingKey,
  type SettingValue,
  type SettingsExport,
  type SettingsValues,
} from '@squirrelcade/core';
import { inArray } from 'drizzle-orm';
import { EventEmitter } from 'node:events';
import type { Db } from './db/index.js';
import { settings as settingsTable } from './db/schema.js';
import { APP_VERSION } from './env.js';

/** Setting values that were refused, each with the reason. */
export class SettingsError extends Error {
  constructor(public readonly issues: SettingIssue[]) {
    super(issues.map((i) => `${i.key}: ${i.message}`).join('; '));
  }
}

/**
 * Settings are cached in memory and written through to the database. Only values
 * that differ from their default are stored, so changing a default in a new
 * version reaches everyone who never changed that setting.
 */
export class SettingsService {
  private values: SettingsValues = defaultSettings();
  readonly events = new EventEmitter<{ changed: [keys: SettingKey[]] }>();

  constructor(private readonly db: Db) {
    this.load();
  }

  private load(): void {
    const values = defaultSettings() as Record<string, unknown>;
    for (const row of this.db.select().from(settingsTable).all()) {
      if (!isSettingKey(row.key)) continue; // A setting removed in a newer version.
      try {
        const parsed = settingDefinitions[row.key].schema.safeParse(JSON.parse(row.value));
        if (parsed.success) values[row.key] = parsed.data;
      } catch {
        // Unreadable value: keep the default.
      }
    }
    this.values = values as SettingsValues;
  }

  get<K extends SettingKey>(key: K): SettingValue<K> {
    const value = this.values[key];
    // Only a list or an object can be changed by its reader; a plain value needs no copy.
    return typeof value === 'object' && value !== null ? structuredClone(value) : value;
  }

  all(): SettingsValues {
    return structuredClone(this.values);
  }

  /** Values safe to send to a browser: secrets are blanked, with a list of which ones are set. */
  forClient(): { values: SettingsValues; secretsSet: SettingKey[] } {
    const values = this.all();
    const secretsSet: SettingKey[] = [];
    for (const key of secretKeys) {
      if ((values[key] as string) !== '') secretsSet.push(key);
      (values as Record<string, unknown>)[key] = '';
    }
    return { values, secretsSet };
  }

  private legacyMail: ((values: Record<string, unknown>) => void) | null = null;

  /** Told of the email settings from before accounts (D218) that a file or an AI wrote, to move onto an account. */
  onLegacyMail(handler: (values: Record<string, unknown>) => void): void {
    this.legacyMail = handler;
  }

  /** Takes the old email settings out of a set of changes: what's left is the settings, and `legacy` waits until they're checked. */
  private splitLegacy(changes: Record<string, unknown>): { rest: Record<string, unknown>; legacy: Record<string, unknown> | null } {
    const old = (LEGACY_MAIL_SETTINGS as readonly string[]).filter((k) => k in changes);
    if (old.length === 0 || !this.legacyMail) return { rest: changes, legacy: null };
    const rest = { ...changes };
    const legacy: Record<string, unknown> = {};
    for (const k of old) {
      legacy[k] = rest[k];
      delete rest[k];
    }
    return { rest, legacy };
  }

  /** Applies all changes or none. Throws SettingsError listing every problem. */
  update(changesIn: Record<string, unknown>): SettingsValues {
    const { rest, legacy } = this.splitLegacy(changesIn);
    return this.apply(rest, legacy);
  }

  /**
   * Checks the settings before anything is written, then saves them and moves the old email settings onto an account
   * together: when either fails, neither happened. The accounts come last, so which account is read is what they chose.
   */
  private apply(changes: Record<string, unknown>, legacy: Record<string, unknown> | null): SettingsValues {
    const { valid, issues } = validateSettingChanges(changes);
    if (issues.length > 0) throw new SettingsError(issues);
    const before = { ...this.values };
    const keys = Object.keys(valid) as SettingKey[];
    // Only real changes are announced: an import passes every setting, and listeners (catalog rebuilds among them) shouldn't react to unchanged ones.
    const changed = keys.filter((k) => JSON.stringify(this.values[k]) !== JSON.stringify((valid as Record<string, unknown>)[k]));
    const now = new Date().toISOString();
    try {
      this.db.transaction((tx) => {
        for (const key of keys) {
          const value = (valid as Record<string, unknown>)[key];
          if (JSON.stringify(value) === JSON.stringify(settingDefinitions[key].default)) {
            tx.delete(settingsTable).where(inArray(settingsTable.key, [key])).run();
          } else {
            tx.insert(settingsTable)
              .values({ key, value: JSON.stringify(value), updatedAt: now })
              .onConflictDoUpdate({ target: settingsTable.key, set: { value: JSON.stringify(value), updatedAt: now } })
              .run();
          }
        }
        Object.assign(this.values, valid);
        if (legacy) this.legacyMail?.(legacy);
      });
    } catch (err) {
      Object.assign(this.values, before);
      throw err;
    }
    if (changed.length > 0) this.events.emit('changed', changed);
    return this.all();
  }

  reset(keys: string[]): SettingsValues {
    const unknown = keys.filter((k) => !isSettingKey(k));
    if (unknown.length > 0) throw new SettingsError(unknown.map((key) => ({ key, message: 'Unknown setting' })));
    const valid = keys as SettingKey[];
    if (valid.length === 0) return this.all();
    this.db.delete(settingsTable).where(inArray(settingsTable.key, valid)).run();
    const defaults = defaultSettings();
    for (const key of valid) (this.values as Record<string, unknown>)[key] = defaults[key];
    this.events.emit('changed', valid);
    return this.all();
  }

  /** Settings that differ from their defaults, in a file that can be imported again. */
  export(): SettingsExport {
    const changed: Record<string, unknown> = {};
    for (const key of settingKeys) {
      if (secretKeys.includes(key)) continue; // Passwords and keys never leave the server in an export.
      if (JSON.stringify(this.values[key]) !== JSON.stringify(settingDefinitions[key].default)) changed[key] = this.values[key];
    }
    return {
      format: SETTINGS_EXPORT_FORMAT,
      version: SETTINGS_EXPORT_VERSION,
      exportedAt: new Date().toISOString(),
      appVersion: APP_VERSION,
      settings: changed as Partial<SettingsValues>,
    };
  }

  /** Replaces all settings with an export: listed values are applied, everything else returns to its default. */
  import(data: unknown): SettingsValues {
    const file = data as Partial<SettingsExport> | null;
    if (!file || file.format !== SETTINGS_EXPORT_FORMAT || typeof file.settings !== 'object' || file.settings === null) {
      throw new SettingsError([{ key: 'file', message: 'Not a Squirrelcade settings export' }]);
    }
    if (typeof file.version !== 'number' || file.version > SETTINGS_EXPORT_VERSION) {
      throw new SettingsError([{ key: 'file', message: `Settings export version ${String(file.version)} is newer than this Squirrelcade supports` }]);
    }
    const { rest: fileSettings, legacy } = this.splitLegacy(file.settings as Record<string, unknown>);
    const { issues } = validateSettingChanges(fileSettings);
    if (issues.length > 0) throw new SettingsError(issues);
    const merged: Record<string, unknown> = { ...defaultSettings(), ...fileSettings };
    // Exports carry no secrets, so an import keeps the ones already saved.
    for (const key of secretKeys) if (!(key in fileSettings)) delete merged[key];
    return this.apply(merged, legacy);
  }
}
