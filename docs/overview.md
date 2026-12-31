# Overview

This document describes the purpose of MeDIA, the components, the flow of the data, the terms, and the settings of the app.

## Purpose

MeDIA helps you to make a list of samples. The main use has three steps:

1. In the Patients view, you add conditions, and you check the number of matching patients and the number of matching samples.
2. You select patients by hand.
3. In the Samples view, you show the samples of the selected patients, and you add conditions such as data types. Then you export all matching samples, or only the samples that you select by hand, as tab-separated values (TSV). For example, you attach the TSV to an application for the use of the samples.

You can also use the Samples view alone, to search all samples with conditions. [user-guide.md](user-guide.md) describes the steps with screenshots.

MeDIA stores only metadata. A data entry tells that a piece of data of one data type exists for one sample, and the data entry can have values such as a file path. The data stay in the systems of the site.

## Components

```
 source data --> data parser --+--> config file --+
                               |                  +--> load command --> database file --> web server --> browser
                               +--> entry file ---+
```

| Component | Responsibility |
|---|---|
| Data parser | A program of each site, in another repository. The data parser reads the source data of the site, and writes a config file and an entry file ([data-files.md](data-files.md)). |
| `app` container | The only container of MeDIA. The container runs the web server, and you run the commands in the container ([commands.md](commands.md)). |
| Load command | Validates the config file and the entry file, and writes the database file. |
| Database file | One DuckDB file, `data/media.duckdb`. The database file has the config file, and the samples, the patients, and the meta fields that the load command creates from the data entries. |
| Web server | A React Router application. The web server reads the database file, shows the views, and creates the TSV ([search.md](search.md)). |

These rules involve more than one component:

- A data parser writes only data entries. The load command creates the samples and the patients from the data entries. If a data parser also wrote samples and patients, then the samples and the patients could disagree with the data entries, and the counts in the views would be wrong.
- The load command stores the config file in the database file together with the data entries. Therefore, the labels and the data types in the views always belong to the loaded data entries.
- Only the load command writes the database file. The web server opens the database file for reading only.
- The browser sends requests only to the web server.

## Terms

| Term | Meaning |
|---|---|
| Patient | A person from whom a site collects data. `patientId` identifies a patient. |
| Sample | The data entries that have the same `sampleId`. A sample belongs to one patient. Usually, a sample is one sampling from one patient on one date. |
| Data entry | One record of metadata. A data entry tells that a piece of data of one data type exists for one sample. A data entry is one line of the entry file. |
| Data type | A type of data, for example a blood test or 16S sequencing. The config file defines the data types as a tree. |
| Field | An attribute of a data entry that a condition can use, for example the sex, the age, or the sampling date. The config file defines the fields. |
| Meta field | An attribute of a data entry that belongs to the data type of the data entry, for example a file path. The config file does not define the meta fields. |
| Config file | The file that defines the fields and the data types of a site. |
| Entry file | The file that has all data entries of a site. |
| Data availability | Whether a sample or a patient has at least one data entry of a data type. |
| Condition | A restriction on the values of one field. The views show the samples and the patients that match all conditions. |
| Patients view | The view in which each row is a patient. |
| Samples view | The view in which each row is a sample. |
| Selected patients | The patients that you select in the Patients view. |
| Selected samples | The samples that you select in the Samples view. |

## Settings

You set the app with variables in the `.env` file. Docker Compose reads the `.env` file in the directory of `compose.yml`. [deployment.md](deployment.md) describes how to deploy the app with these settings.

| Variable | Meaning |
|---|---|
| `MEDIA_BIND_HOST` | The address of the host on which Docker Compose publishes the app. The default is `127.0.0.1`. |
| `MEDIA_PORT` | The port of the host on which Docker Compose publishes the app. The default is `8080`. |
| `BASIC_ENABLED` | Whether the web server requires Basic authentication: `true` or `false`. The default is `false`. |
| `BASIC_AUTH_USER` | The user name of the Basic authentication |
| `BASIC_AUTH_PASS` | The password of the Basic authentication |

- If `BASIC_ENABLED` is `true`, then every path of the web server requires the authentication, including the TSV export.
- If `BASIC_ENABLED` is `false` or empty, then the web server answers every request without authentication. In that case, limit the hosts that can connect to the port of the app. This limit does not stop the other users of these hosts. This limit also does not stop a web page of another site that a person opens in a browser on one of these hosts, because the browser can connect to the app. Therefore, if the data are confidential, then set `BASIC_ENABLED` to `true`.
- If `BASIC_ENABLED` has another value, then the web server does not start. If the web server ignored the value, then a mistake in the value would run a deployment without authentication.
- If `BASIC_ENABLED` is `true` and the user name or the password is empty, then the web server does not start. The settings have no default password, so that a deployment cannot run with a password that everyone knows.
- Enclose the password in single quotes, for example `BASIC_AUTH_PASS='pa$word'`. Without the single quotes, Docker Compose changes the value of the `.env` file. For example, a `$` starts the name of a variable, a `#` after a space starts a comment, and Docker Compose removes the spaces at the two ends of the value. Then the web server gets another password. Between the single quotes, Docker Compose keeps every character, with one exception: write a single quote as `\'`. Therefore, a password cannot end with a backslash.
- With the default `MEDIA_BIND_HOST`, only the host itself can connect to the app. To accept requests from other hosts, set `MEDIA_BIND_HOST` to an address of the host, or to `0.0.0.0` for every address. The app does not encrypt the requests, so read [Accept requests from other hosts](deployment.md#accept-requests-from-other-hosts) first.
