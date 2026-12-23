# Multiple users

## Goal

Several people use one installation, each with their own settings, progress, reviews and backups. People who are added see readings, words, reviews and a voice. They never need a key or a provider.

## Approaches

| Approach | Trade-off |
| --- | --- |
| A user column in every table | One database, but every query must filter by user. One missed filter shows another person's data. Existing data must be migrated. |
| One database file per person (chosen) | Each file is a complete database of about 3 MB. No query can reach another person's data. The existing file becomes the owner's without migration. Removing a person deletes one file. |
| One container per person | No code, but each person needs a port, an address and upgrades. |

## Rules

- `reader.sqlite` belongs to the owner. Other people use `users/<id>.sqlite`. Library files are installed into each one when it is first opened.
- `login.json` holds each person's name, scrypt hash, session hashes and AI permission. The v0.3.0 format is read as an owner without a username. The first correct sign-in sets it.
- The owner is the only administrator and cannot be removed. There is no public sign-up.
- The owner adds people, resets passwords, allows AI use and removes people.
- API keys, provider, model, Ollama URL and Azure region belong to the owner. Others cannot read or change them. A person allowed to use AI generates readings with the owner's choices.
- AI use is off for new people.
- Changing a password signs out that person's other devices.
- Wrong passwords are limited per name and address, and per address, so that one person's mistakes do not block the household.
- Without a password the app works for one person as before.
- Controls that cannot work are hidden: Generate readings appears only when a model is set and the person may use AI. Azure appears for others only when a key is saved.

## Failure cases to test

- A person cannot read, change or restore another person's data, or call an owner action.
- A backup made by the owner and restored by someone else does not change owner settings.
- A removed person is signed out, their file is deleted and a running generation does not recreate it or stop the server.
- Names that differ only in case, width or surrounding spaces are the same name.
- An unknown name and a wrong password give the same answer.
