# Deployment

This document describes how to deploy MeDIA on a host, how to update a deployment, how to move from the version that uses Elasticsearch, and how to find the reason if a deployment does not work. [overview.md](overview.md) defines the settings, and [commands.md](commands.md) describes the commands that validate and load the data files.

## Requirements

- A Linux host for x86-64 with Docker and Docker Compose. The command `docker compose version` must print a version. The older command `docker-compose` is not enough.
- At least 2 GB of memory for the `app` container. The web server and the load command share the memory. With 1 GB, the operating system can stop a load of 100,000 patients, and the web server can fail to answer while several browsers download large TSV files. More patients and more downloads at the same time need more memory.
- Free space for the directory `data/`, in addition to the entry file itself: about 4 times the size of the entry file if a data entry has up to 5 meta fields, and about 12 times the size of the entry file if a data entry has more meta fields. The load command writes a new database file next to the current one, and the load command and the web server write data that does not fit in the memory into temporary files in `data/`. The temporary files of the load command have the patient ID and the sample ID one time for each meta field of a data entry.

The host does not need a connection to the internet. If the host has no connection, then download the files on another computer and copy the files to the host.

## First deployment

1. Download these files from a [release](https://github.com/MeDIA-team/MeDIA/releases) into one directory: `compose.yml`, `media_app_<image tag>.tar.gz`, and `SHA256SUMS`.
2. Check the files. The command must print `OK` for the two files.

   ```bash
   sha256sum --ignore-missing -c SHA256SUMS
   ```

3. Load the app image into Docker.

   ```bash
   docker load --input media_app_<image tag>.tar.gz
   ```

4. Create a directory for the deployment with `compose.yml` and the directory `data/`.

   ```bash
   mkdir -m 700 <deployment directory>
   cp compose.yml <deployment directory>/
   cd <deployment directory>
   mkdir -m 700 data
   ```

   Create `data/` before the first start. If `data/` does not exist, then Docker creates the directory. In that case, the owner can be `root`, and then you cannot put files into `data/`. The mode `700` keeps the other users of the host from reading the files of the deployment: the data, and the password in `.env`.

5. Write the settings into the file `.env` in the deployment directory. For example, these settings turn on Basic authentication:

   ```bash
   BASIC_ENABLED=true
   BASIC_AUTH_USER=<user name>
   BASIC_AUTH_PASS='<password>'
   ```

   [overview.md](overview.md#settings) defines all settings and their defaults. Without `.env`, the app answers without authentication, and only the host itself can connect to the app at port 8080. In that case, every user of the host can read all data through the app, and the mode `700` of step 4 does not prevent this access. Therefore, if other persons can log in to the host, then set `BASIC_ENABLED` to `true`. Do not write a setting into `compose.yml`, because an update replaces `compose.yml`.

6. Start the app.

   ```bash
   docker compose up -d
   docker compose logs --follow app
   ```

   After a few seconds, the log must have a line with the text `The web server listens on the port 8080`. The port 8080 is the port in the container. The port on the host is `MEDIA_PORT`. To leave the log, press Ctrl+C. The app continues to run.

7. Copy the config file and the entry file of the data parser into `data/`, and load the two files.

   ```bash
   cp <config file> data/config.json
   cp <entry file> data/data.jsonl
   docker compose exec app npm run data:load -- data/config.json data/data.jsonl
   ```

8. Open `http://localhost:8080` in a browser on the host.

If you change `.env` later, then run `docker compose up -d` again. To replace the data later, do step 7 again. You do not restart the app after a load. To stop the app, run `docker compose down`. The files in `data/` stay.

Keep the last config file and the last entry file. The database file has only the content of the two files, so the two files and `.env` are the backup of a deployment.

## Accept requests from other hosts

With the default settings, only the host itself can connect to the app. To accept requests from other hosts, set `MEDIA_BIND_HOST` ([overview.md](overview.md#settings)).

A firewall on the host does not always protect the port of the app, because Docker can send a request to the container before the firewall applies its rules. Therefore, do not use only a firewall on the host to limit the access. Set `MEDIA_BIND_HOST` to one address of the host and not to `0.0.0.0`, set `BASIC_ENABLED` to `true`, or use a firewall outside the host.

The app uses HTTP without encryption. Basic authentication sends the user name and the password with each request, and a computer on the network between the browser and the app can read the user name, the password, and the data. Therefore, if you do not trust every part of the network, then put a proxy that accepts HTTPS before the app:

- If the proxy runs on the same host, then keep the default `MEDIA_BIND_HOST`, so that a request from another host reaches the app only through the proxy.
- Set the maximum size of a request body in the proxy to 64 MiB, which is the limit of the app. A request has the IDs of the selected patients and the selected samples, and many proxies have a smaller limit by default. For example, nginx has a limit of 1 MiB, and the setting is `client_max_body_size`.
- Give the app a host name of its own, for example `https://media.example.org/`. The app does not work under a path such as `https://example.org/media/`.

## Update

An update replaces `compose.yml` and the app image. `.env` and `data/` do not change.

1. Do steps 1 to 3 of [First deployment](#first-deployment) with the new release.
2. In the deployment directory, keep the current `compose.yml` under another name, and copy the new `compose.yml` into the directory.

   ```bash
   cp compose.yml compose.yml.before
   cp <download directory>/compose.yml .
   ```

3. Start the new version.

   ```bash
   docker compose up -d
   ```

4. Open the app in a browser. If the app shows "The app cannot read the database file.", then the new version uses another format of the database file. In that case, load the config file and the entry file again.

To return to the version before, copy `compose.yml.before` to `compose.yml`, and run `docker compose up -d`. Docker keeps the image of the version before until you remove the image with `docker image rm`.

## Move from the version that uses Elasticsearch

The version that uses Elasticsearch has the file `docker-compose.yml`, and runs the two containers `media_app` and `media_db`. The new version has another directory, other settings, and another form of the data. The two versions can run at the same time on two ports, so you can compare the two versions before you stop the old version.

You get the data for the new version in one of two ways:

| Way | When to use |
|---|---|
| Create the data files again with a data parser that writes the formats of [data-files.md](data-files.md) | You have the source data and such a data parser. The new files do not need placeholders for unknown values. |
| Write the data files from the Elasticsearch indices with `es:export` ([commands.md](commands.md#export-from-elasticsearch)) | You do not have the source data or such a data parser. |

1. Find the name of the current deployment.

   ```bash
   docker inspect media_app --format '{{index .Config.Labels "com.docker.compose.project"}}'
   ```

2. Do steps 1 to 6 of [First deployment](#first-deployment) in a new directory. Follow two more rules:

   - Give the new directory a name that differs from the name of step 1, also without regard to uppercase and lowercase letters. Docker Compose uses the name of the directory as the name of the deployment. If the two names are the same, then the new version replaces the container of the old version, and a stop of the old version removes the new version.
   - Set `MEDIA_PORT` in `.env` to a free port, for example `8081`, because the old version uses the port 8080 by default.

   The new version does not read the settings in `docker-compose.yml`. The old version has Basic authentication and accepts requests from other hosts by default, and the new version does not. Therefore, write the settings that you need into `.env`.

3. If you use `es:export`, then connect the new `app` container to the network of the old version, and write the data files. `db` is the name of the Elasticsearch service in `docker-compose.yml`.

   ```bash
   docker network connect media_network "$(docker compose ps -q app)"
   docker compose exec app npm run es:export -- http://db:9200 data/export
   ```

4. Load the data files. For the files of `es:export`, run this command:

   ```bash
   docker compose exec app npm run data:load -- data/export/config.json data/export/data.jsonl
   ```

5. Open the two versions in a browser, and compare the number of patients and the number of samples. A data parser that creates other data entries than before gives other numbers.
6. Stop the old version in its directory. If the old version was started with `docker-compose`, then use `docker-compose` here.

   ```bash
   docker compose down
   ```

7. In the new directory, set `MEDIA_PORT` in `.env` to the port that you want, and start the app again. With `--force-recreate`, Docker Compose creates a new container without the connection to the network of the old version, also if `.env` did not change. Then remove the network.

   ```bash
   docker compose up -d --force-recreate
   docker network rm media_network
   ```

To return to the old version, run `docker compose down` in the new directory. Then run `docker network create media_network`, and start the old version in its directory. The old version keeps its data in `Elasticsearch/data/`, so do not remove the old directory until you no longer need the old version.

## Troubleshooting

Start with the state and the log of the container. Run the commands in the deployment directory.

```bash
docker compose ps --all
docker compose logs --tail 50 app
```

| Symptom | Reason and solution |
|---|---|
| `docker compose ps` shows `Restarting`, or an uptime that stays at a few seconds | The web server does not start, and Docker starts the container repeatedly. The log has the reason, for example `BASIC_ENABLED is "yes". Set BASIC_ENABLED to true or false.` Correct `.env`, and run `docker compose up -d`. |
| `docker compose up` ends with `failed to read dockerfile` | Docker does not have the image of `compose.yml` and cannot pull the image. Docker Compose then tries to build the image, and a deployment has no source files. Load the image file of the same release as `compose.yml`. `docker image ls` shows the image tags that Docker has. |
| `docker compose up` ends with `port is already allocated` or `address already in use` | Another program uses the port. Set `MEDIA_PORT` to another port. |
| A browser on another host cannot connect | The default address is `127.0.0.1`. Set `MEDIA_BIND_HOST` ([overview.md](overview.md#settings)). If the browser still cannot connect, then check the firewalls on the host and in the network. |
| The browser repeatedly asks for the user name and the password | The password in the container differs from the password that you enter. Enclose the password in `.env` in single quotes, and run `docker compose up -d`. To see the password in the container, run `docker compose exec app printenv BASIC_AUTH_PASS`. |
| You cannot copy a file into `data/` (`Permission denied`) | Docker created `data/`, and the owner is `root`. Change the owner with `sudo chown "$(id -u)" data`, and the mode with `chmod 700 data`. |
| `data:load` fails with `failed to offload data block` or `No space left on device` | The host does not have enough free space for the temporary files in `data/`. The message can tell you to increase the memory limit, but more free space is enough. The data of the app did not change. Free the space of [Requirements](#requirements), and load the files again. |
| "The app has no data." | No load is complete. Load the config file and the entry file. |
| "The app cannot read the database file." | Another version of the app wrote the database file. Load the config file and the entry file again. |
| `data:load` ends without a message about the result, and the exit status is 137 | The operating system stopped the command, because the memory was not enough. The data of the app did not change. The next `data:load` command removes the files that the stopped command left in `data/`. Give the container more memory, or run `docker compose restart app` and load the files again. |
| A view or a TSV export fails only with many selected rows, and a proxy is before the app | The proxy refuses the request with the status 413. Increase the maximum size of a request body in the proxy. |
