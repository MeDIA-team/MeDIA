# Commands

This document describes the commands that validate and load the data files, and the command that writes the data files of a deployment that uses Elasticsearch. [data-files.md](data-files.md) defines the formats of the config file and the entry file.

Run the commands in the `app` container. A path in the arguments is a path in the container. The container mounts the directory `data/`, which is next to `compose.yml`, on `/app/data`. Therefore, put the files into `data/`, and write a path in the form `data/<file>`.

```bash
docker compose exec app npm run <command> -- <arguments>
docker compose exec app npm run data:validate -- data/config.json data/data.jsonl
```

| Command | Arguments | Use |
|---|---|---|
| `data:validate` | `<config file> <entry file>` | Check the two files. The command does not change the data of the app. |
| `data:load` | `<config file> <entry file>` | Replace all data of the app with the content of the two files. |
| `es:export` | `<Elasticsearch URL> <output directory> [--force]` | Move the data of a deployment that uses Elasticsearch. The command writes a config file and an entry file from the Elasticsearch indices. |

If a command succeeds, then the exit status is 0. If a command fails, then the exit status is not 0.

## Validate the files

`data:validate` checks the config file against the JSON Schema and the rules of the config file. Then the command checks each line of the entry file against the config file and the rules of the entry file. For each error, the command prints the reason. For an error in the entry file, the command also prints the line number. If the config file has an error, then the command does not check the entry file, because the rules of the entry file need the config file.

## Load the files

`data:load` does these steps in order:

1. The command validates the two files with the same checks as `data:validate`.
2. The command writes a new database file next to the current database file. The new database file has the config file, and the samples, the patients, and the meta fields that the command creates from the data entries.
3. The command replaces the current database file, `data/media.duckdb`, with the new database file.

The load follows these rules:

- The command replaces all data. A data entry that is not in the entry file does not stay in the app. Therefore, always load the complete entry file. If you load the same two files again, then the data of the app do not change.
- If a step fails, then the current database file does not change, and the web server continues to show the current data.
- While the command runs, the directory `data/` also has files with names that start with `media.duckdb.` and have `.tmp`. If the operating system stops the command, then these files stay, and the next `data:load` command removes the files.
- After step 3, the web server uses the new database file. You do not restart the `app` container.
- Run one `data:load` command at a time. If two `data:load` commands run at the same time, then one command decides the data of the app, and the other command can fail. The database file never has a mix of the data of the two commands.

## Export from Elasticsearch

A MeDIA deployment that uses Elasticsearch keeps the data in Elasticsearch indices. To move the data of such a deployment into the database file, run `es:export`, and then load the two files that the command writes.

```bash
docker compose exec app npm run es:export -- http://<Elasticsearch host>:9200 data/export
docker compose exec app npm run data:load -- data/export/config.json data/export/data.jsonl
```

`es:export` reads the `config` index and the `data` index. The command writes `config.json` and `data.jsonl` into the output directory, in the formats of [data-files.md](data-files.md). The export follows these rules:

- The command runs in the `app` container, so the Elasticsearch URL is an address that the `app` container can reach. [deployment.md](deployment.md#move-from-the-version-that-uses-elasticsearch) describes how to connect the container to the network of Elasticsearch. The command sends no user name and no password, so Elasticsearch must answer without authentication.
- The command does not read the `sample` index and the `patient` index, because the load command creates the samples and the patients from the data entries.
- In the `config` index, each field has the key `form`. The config file has no `form`, so the command removes `form` from each field. The command does not change the other parts of the config.
- The command does not change the values of the data entries, except that the command reads and writes a number as a double-precision number. Therefore, `1.0` becomes `1`, and a number with more than 15 significant digits can change.
- If the data entries have placeholders for unknown values, then the placeholders stay. To remove the placeholders, change the data parser and create the entry file again.
- The command does not validate the two files, because the load command validates the two files. Elasticsearch accepts a data entry that the entry file does not accept, for example a meta field with a list of values. The load command reports such a data entry.
- If `config.json` or `data.jsonl` is in the output directory, then the command fails and does not change the two files. To replace the two files, add `--force`.
- The command writes the two files under temporary names. After the command writes every data entry of the `data` index, the command gives the two files the names `config.json` and `data.jsonl`. Therefore, if the command fails, then the output directory has no incomplete `config.json` and no incomplete `data.jsonl`.
