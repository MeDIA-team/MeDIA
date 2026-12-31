# User guide

This document describes how to find patients and samples in MeDIA, and how to export the list as tab-separated values (TSV). [search.md](search.md) defines the exact rules of the conditions, the counts, and the TSV. [overview.md](overview.md#terms) defines the terms.

The screenshots show synthetic data. The names of the fields and the data types, for example "Research" and "Skin image", come from the data of each site.

## Before you start

Open the address that the administrator of your site gives you. If the browser asks for a user name and a password, then enter the ones of your site.

Use Chrome with a window that is at least 1,200 pixels wide. MeDIA is tested only with Chromium, the base of Chrome. In a narrow window, or with a large zoom of the browser, the table has little space.

## The screen

![The Patients view with four numbered parts](images/user-guide/patients.png)

1. The two views. In the Patients view, each row is a patient. In the Samples view, each row is a sample. The Patients view is pink, and the Samples view is blue. The conditions stay the same when you change the view.
2. The Conditions pane. You narrow the patients and the samples here.
3. The table. You select rows here.
4. The Columns pane. You choose the columns of the table and of the TSV here.

The usual way to make a list of samples is as follows:

1. In the Patients view, [add conditions](#add-conditions) and [select patients](#select-patients).
2. In the Samples view, [narrow the samples of the selected patients](#show-the-samples-of-the-selected-patients).
3. [Choose the columns](#choose-the-columns), and [export the TSV](#export-the-tsv).

You can also use only the Samples view, and search all samples with conditions.

## Add conditions

![The Conditions pane with three conditions](images/user-guide/conditions.png)

Select a value in the Conditions pane to add a condition. The view changes immediately.

- The top of the pane (1) shows how many patients and how many samples match all conditions.
- The applied conditions (2) are below the numbers. To remove a condition, press its `×`. To remove all conditions, press "Clear all".
- If you select two or more values of one field, then a sample needs only one of the values. If you add conditions of two or more fields, then a sample must match all of them. In the screenshot, the samples are of a female patient, with an age from 30 to 60, and of the research "Biomarker" or "Genome".
- The number next to a value shows how many rows match if you select only this value in the field. The numbers next to the data types can follow another rule ([Conditions on data types](#conditions-on-data-types)).
- If a field has too many values for a list, then enter a part of the value into "Find a value…".
- For a number or a date, enter the lower limit, the upper limit, or both, and press Enter. For a date, you can also press a period, for example the last 5 years.
- "(no value)" finds the samples for which the value is unknown.

In the Patients view, a patient matches if at least one sample of the patient matches all conditions. The column "Samples" shows the number of matching samples, for example "3 of 13". The other columns show the values of all samples of the patient.

### Conditions on data types

![The condition on data types with the mode "All in one patient"](images/user-guide/data-types.png)

Open a group of data types, and select data types. If you select two or more data types, then the mode decides how MeDIA combines the data types:

| Mode | Use |
|---|---|
| All in one sample | You need samples that have all selected data types. |
| All in one patient | You need patients that have all selected data types, also if the data types are in different samples. |
| Any | You need samples that have at least one of the selected data types. |

In the modes "All in one sample" and "All in one patient", the number next to a data type shows how much of the current result has the data type. The Samples view shows the number of matching samples that have the data type, and the Patients view shows the number of patients of these samples.

## Select patients

![The table with three selected patients](images/user-guide/selected-patients.png)

Select the checkbox of a row to select the patient. The line above the table (1) shows the number of selected patients. You select samples in the Samples view in the same way.

- The checkbox in the header of the table (2) selects all rows of the current page.
- "Select all" adds all rows that match the conditions, from every page.
- "Clear selection" removes all rows from the selection. After "Select all" or "Clear selection", "Undo" returns to the selection from before.

The selection stays when you change the conditions. Therefore, you can search with one condition and select patients, and then search with another condition and add patients. If some selected rows do not match the current conditions, then the line shows the number of these rows.

## Show the samples of the selected patients

![The Samples view with the samples of three selected patients](images/user-guide/samples-of-selected-patients.png)

Press "Show samples" above the table of the Patients view. The Samples view opens, and the condition "Only the samples of the selected patients" is active. To see the samples of the other patients again, clear the checkbox of this condition.

The conditions of the Patients view are still active, so the table has only the samples that match these conditions. To see every sample of the selected patients, remove the other conditions.

## Choose the columns

![The Samples view with columns for data availability and for a file path](images/user-guide/samples-columns.png)

Select the columns in the Columns pane. Each view has its own columns.

| Part of the pane | Column |
|---|---|
| Fields | The values of a field, for example the sex or the sampling date |
| Data availability | A filled circle if the row has data of the data type, and an empty circle if not |
| Meta fields | The details that a data type has, for example the file path |

![The Columns pane with the text "rna"](images/user-guide/columns.png)

To find a column, enter a part of its name, or of the name of its data type, into "Find a column…".

- To sort the rows, choose a column in "Sort by". The button on the right side of "Sort by" changes between the ascending order and the descending order.
- To copy a text value, press the value. The table shortens a long value, but the copy has the whole value.

## Export the TSV

![The Samples view with the two export buttons](images/user-guide/export.png)

Each view has two export buttons:

1. The button in the Conditions pane exports all rows that match the conditions, from every page.
2. The button above the table exports only the selected rows, also the rows that do not match the current conditions. The button appears after you select a row.

The file has the columns and the order of the table. The first line has the `id` values of the columns, for example `samplingDate`, and not the names that the view shows. If a cell has more than one value, then `, ` separates the values.

The name of the file has the view and the time of the export, for example `MeDIA_samples_2026-12-31T120000.tsv`. If the file has only the selected rows, then the name also has `selected`, for example `MeDIA_samples_selected_2026-12-31T120000.tsv`.

The file is UTF-8 text with a byte order mark, so a spreadsheet program can show Japanese text. If you read the file with a program, then remove the byte order mark, and use tab characters as separators and `"` as the quotation mark. In these examples, replace the name of the file with the name of your file:

```python
import csv

csv.field_size_limit(2**31 - 1)

with open("MeDIA_samples_2026-12-31T120000.tsv", encoding="utf-8-sig", newline="") as file:
    rows = list(csv.DictReader(file, delimiter="\t"))
```

```python
import pandas

rows = pandas.read_csv("MeDIA_samples_2026-12-31T120000.tsv", sep="\t", encoding="utf-8-sig", dtype=str, keep_default_na=False)
```

```r
rows <- read.delim("MeDIA_samples_2026-12-31T120000.tsv", fileEncoding = "UTF-8-BOM", check.names = FALSE, colClasses = "character", na.strings = "")
```

The examples read each value as text, so that the values are the same as in MeDIA. Without the last two options, pandas and R change some values. For example, the ID `0012` becomes the number 12, and the text `NA` becomes a missing value. The line with `field_size_limit` is necessary because a cell of the Patients view can be longer than the default limit of the Python module `csv`.

If a text starts with `=`, `+`, `-`, or `@`, then the file has a `'` before the text. Without the `'`, a spreadsheet program can run the text as a formula. The `'` is not a part of the value in MeDIA.

## Return to the same result

- The URL has the conditions, the order of the rows, and the page. To see the same conditions again, bookmark the URL, or send the URL to a person who can open MeDIA.
- The browser stores the columns and the two selections, also after you close the browser. The URL does not have them. In another browser or on another computer, MeDIA starts with the first columns and with no selected row. To give a selection to another person, export the TSV.
- After the administrator loads new data, the same URL can show other rows.
