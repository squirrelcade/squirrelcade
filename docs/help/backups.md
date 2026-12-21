# Backups and updates

## Backups

Everything Squirrelcade knows is in the database file in the `/config` folder, plus two things beside it: the Leaves database (`magazines.db`, which holds the dates, page offsets and notes you entered by hand) and the shelf photos from the Shelf audit (`/config/audit`). Each backup saves all three together: the backup is the `.db` file, with a `.magazines.db` file and a `.audit` folder of the same name beside it. Restoring puts all three back and keeps the old ones as `before-restore` copies (the magazines' one without its page text, unless the old file was damaged). A backup made by an older version has only the database, and restoring it leaves your Leaves data and photos as they are. Squirrelcade backs it up every week by default (Settings > Tasks: every 1 to 30 days; daily while you change a lot) and keeps the last 14 backups (a setting), in `/config/backups` or the folder named in **Settings > Storage and backups**.

- **The text of your magazines' pages isn't in a backup.** It's most of the Leaves database, often gigabytes, and it can be had again. Restoring on the same server keeps the text you have for every issue whose file hasn't changed. On a new server, or if the Leaves database was lost, the text comes back from your text folder, from an exported zip, or by text recognition, which can take many nights for a large collection. To keep a copy of it, export it now and then: **Settings > Magazines > Share the text with a friend > Export the text**.
- **System > Backups:** **Back up now**, download a backup, or restore one. A restore happens at the next start, and the database it replaces is kept beside it. If the magazines or the shelf photos can't be restored, they stay as they were, the rest is restored, and the server's log says why. The download is the database alone. To keep or move a whole backup by hand, copy the `.db` file together with the `.magazines.db` file and the `.audit` folder of the same name.
- **A copy off this disk:** mount another folder (a NAS share, say) and name it in Settings > Storage and backups > Second backup folder: each backup is copied there too. A missing folder shows as a health warning.
- Before each update that changes the database, Squirrelcade keeps a copy of the database as it was.
- **Every backup is checked:** a new one counts only once SQLite's own check says it's sound, and its copy in the second folder must come out whole. One that fails is set aside (as a ".bad" file, never offered for a restore), the older backups are kept, and you get a message that the backup failed. If only the magazines, the shelf photos or the copy in the second folder failed, the backup of the database still counts, and the message says what's missing.

Settings can also be exported to a file and imported again (Settings, any page: **Export**, **Import**); passwords and keys are never exported. Before a file is applied, the import window lists what it changes (each setting, before and after) and anything in it that isn't a setting; a file written by an AI helping you set up works the same way ([AI-assisted setup](ai-setup.md)).

## Updating Squirrelcade

With Docker, pull the new image and recreate the container (`docker compose pull`, then `docker compose up -d`). A NAS app has steps of its own (Synology's Container Manager needs the old image deleted first): see [Updating later](../guide/install.md#updating-later) in the install guide. A tool can watch for new versions: What's Up Docker or the community-maintained Watchtower update Squirrelcade by themselves, and Diun only tells you. The database is updated at the first start, after that copy is made. After an update, the first visit shows what's new (System > Status shows it again). Each version's changes are in the [changelog](../../CHANGELOG.md).

## Health

A health check runs every 6 hours (a setting) and **System > Status** shows its findings: a missing or unwritable folder, old backups, a disk running out of room, a Playnite folder gone quiet. With [notifications](notifications.md) set up, each new problem sends one message.
