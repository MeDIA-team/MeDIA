# MeDIA: Medical Data Integration Assistant

MeDIA is a web application to find patients and samples in multimodal medical data. A site collects several types of data from the samples of each patient, for example medical records, blood tests, and sequencing data. MeDIA shows which types of data exist for each patient and for each sample. In MeDIA, you narrow the patients with conditions, select patients, and export the list of the samples of the selected patients as tab-separated values (TSV).

MeDIA stores only metadata, for example a sampling date and a file path. A data parser of each site creates the metadata from the source data of the site. The data parsers are in other repositories.

## Documentation

The documents in `docs/` are the specification of MeDIA. If you change the specification, then change the documents first.

| File | When to open the file |
|---|---|
| [docs/overview.md](docs/overview.md) | You want to know the purpose of MeDIA, the components, the flow of the data, the terms, and the settings of the app. |
| [docs/user-guide.md](docs/user-guide.md) | You use MeDIA in a browser to find patients and samples and to export a list as TSV. |
| [docs/deployment.md](docs/deployment.md) | You deploy or update MeDIA on a host, you move from the version that uses Elasticsearch, or a deployment does not work. |
| [docs/data-files.md](docs/data-files.md) | You write or change a data parser, and you need the formats of the config file and the entry file. |
| [docs/commands.md](docs/commands.md) | You validate or load the data files, you write the data files from Elasticsearch, or you change how the app loads the data files. |
| [docs/search.md](docs/search.md) | You change what the views show: the conditions, the selected rows, the counts, the rows and the columns, the place of the state, and the TSV export. |
| [docs/development.md](docs/development.md) | You run MeDIA on your machine, run the lint and the tests, update the dependencies, or run the end-to-end tests. |
| [docs/testing.md](docs/testing.md) | You write a test, and you need the kinds of tests, the mock boundary, and the rules that keep the tests independent. |
| [docs/release.md](docs/release.md) | You create a release, or you want to know the content of a release. |

## License

Apache License 2.0 ([LICENSE.txt](LICENSE.txt)).
