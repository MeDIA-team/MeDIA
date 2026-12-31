# Search

This document defines what the Patients view and the Samples view show: the conditions, the selected rows, the counts, the rows and the columns, the place of the state, and the export as tab-separated values (TSV). [overview.md](overview.md) defines the terms.

## Two views with the same conditions

The Patients view lists patients, and the Samples view lists samples. The two views use the same conditions. If you move from one view to the other view, then the conditions stay.

The web server evaluates the conditions on samples:

- The Samples view shows the samples that match the conditions.
- The Patients view shows the patients that have at least one sample that matches the conditions.

Therefore, the number of matching patients and the number of matching samples are the same in the two views. You narrow the patients in the Patients view, and then you see the matching samples in the Samples view without entering the conditions again.

The two views have different colors, so that you can see which view is open. The Patients view is pink, and the Samples view is blue.

## Conditions

A sample matches the conditions if the sample matches the condition of every field that has a condition (AND). A sample matches the condition of one field if the sample matches one of the values of the condition (OR).

| Type of the field | Condition | A sample matches if |
|---|---|---|
| `string` | One or more values | The sample has one of the values. |
| `integer`, `date` | A range. The lower limit or the upper limit can be empty. | The sample has a value in the range. The range includes the two limits. |

- A sample can have more than one value of a field ([data-files.md](data-files.md)). The sample matches if one of the values matches.
- If at least one sample in the database file has no value of a `string` field, then you can also select "no value" for the field. "No value" matches the samples that have no value of the field.
- A sample that has no value of a field does not match a range of the field.
- A range whose lower limit is after its upper limit matches no sample. A view does not search with such a range from its inputs, and tells the reason, because a result without rows does not tell which input is wrong.
- A date that the calendar does not have, for example February 31, is not a limit, and the condition from before does not change.
- For a `date` field, a view also offers periods that end today, for example the last month. A period sets the lower limit to the first day of the period, and leaves the upper limit empty. The URL has the date and not the period. Therefore, the same URL shows the same rows on a later day.
- The condition of the field `dataType` also has a mode ([Condition on data types](#condition-on-data-types)).

## Condition on data types

The condition on data types has three modes. The mode decides how the web server combines the selected data types. The default mode is "All in one sample".

| Mode | A sample matches the condition on data types if |
|---|---|
| All in one sample | The sample has all selected data types. |
| All in one patient | The sample has at least one selected data type. In addition, for each selected data type, the patient of the sample has a sample that has the data type and that matches the conditions of the other fields. |
| Any | The sample has at least one selected data type. |

Use "All in one patient" to find the patients that have the selected data types in different samples. For example, a patient has a blood test in one sample and 16S sequencing in another sample.

In the mode "All in one patient", the conditions of the other fields apply to each sample that has a selected data type, because values such as the age and the sampling date belong to a sample. For example, if the sampling date has the lower limit `2020-01-01`, then a patient matches only if the sample with the blood test and the sample with the 16S sequencing both have a sampling date on or after `2020-01-01`.

## Selected patients and selected samples

In the Patients view, you select patients. In the Samples view, you select samples. If the conditions change, then the two selections stay.

You select one row, the rows of the current page, or all rows that match the conditions. If you select all matching rows, then the view adds the rows of every page to the selection, and the rows that you selected before stay selected.

Next to the number of selected rows, each view shows how many of the selected rows do not match the conditions. The table does not show these rows, but the TSV export of the selected rows has them. The number also includes each selected ID that is not in the database file, for example after a load command removes a sample.

| Selection | Use |
|---|---|
| Selected patients | A condition of the Samples view, and the TSV export of the Patients view |
| Selected samples | The TSV export of the Samples view |

The Samples view has one more condition: only the samples of the selected patients. The web server combines this condition with the other conditions (AND). If no patient is selected, then no sample matches this condition. The Patients view does not have this condition. Therefore, while this condition is active, the counts of the Samples view differ from the counts of the Patients view. If another condition is also active, then the Samples view shows how many of all samples of the selected patients match the other conditions, because the table does not have every sample of the selected patients.

- The browser stores the IDs of the selected patients and the IDs of the selected samples in the local storage. The web server does not store the IDs. Therefore, the two selections are the same in every tab of the browser, and the two selections stay after you close the browser.
- The browser sends the IDs in the body of a request. While the condition on the selected patients is active, each request has the IDs of the selected patients. A request for the result of a view has the IDs of the selected rows of the view, because the web server counts the selected rows that do not match. A request for a TSV export of the selected rows also has the IDs of the selected rows.
- The IDs are in the body and not in the URL, because the maximum length of a URL would limit the number of selected rows.
- The web server reads at most 64 MiB of the body of a request, and answers a larger body with the status 413. Without this limit, one large request can use all the memory of the web server. The limit does not decide the number of selected rows, because the local storage of a browser holds much less than 64 MiB.

## Counts

Each view shows the number of matching patients and the number of matching samples, together with the number of all patients and the number of all samples in the database file.

Next to each value of a condition, each view shows a count. The Patients view counts patients, and the Samples view counts samples.

- The count of a value is the number of rows that match if the value is the only value in the condition of the field. The conditions of the other fields do not change. The count does not use the current condition of the field itself. If the count used the current condition of the field, then, after you select one value, every other value of the field would have the count 0, and you could not compare the values.
- For a `string` field, a view lists the values that the field has in the database file. If the field has more values than a fixed number, then the view lists no value at first. You enter text, and the web server returns the values that contain the text, up to the fixed number. The search does not compare the case of the letters `A` to `Z`, and the view removes the spaces at the start and at the end of the text. The web server does not send every value of a field to the browser, because a field such as `patientId` has one value for each patient.
- In the modes "All in one sample" and "All in one patient", the count of a data type follows another rule. The Samples view counts the matching samples that have the data type, and the Patients view counts the patients of these samples. In these two modes, each selected data type makes the result smaller, so the count shows how much of the current result has the data type.

## Rows and columns

| View | Content of a row |
|---|---|
| Samples view | The values of one sample |
| Patients view | The values of all samples of one patient, and the number of samples of the patient that match the conditions |

A row of the Patients view includes the samples that do not match the conditions, because the row describes the patient. If a cell has more than one value, then the cell has each different value one time. The table shortens a cell that has more than three values. For an `integer` field or a `date` field, the cell shows the smallest value and the largest value. For another column, the cell shows three values, and you open the other values.

To copy a text value, press the value. If a text value is long, then the cell shows only the start and the end of the value, because long values such as file paths often differ only at the end. For `patientId`, the cell shows only the start of a long value. The copy always has the whole value. A text value is a value of a `string` field or a value of a meta field.

The Patients view always shows the number of matching samples of each patient. You choose the other columns of each view. A column is one of three kinds:

| Kind of column | Content of a cell |
|---|---|
| Field | The values of the field |
| Data availability of a data type | Whether the row has at least one data entry of the data type |
| Meta field of a data type | The values of the meta field in the data entries of the data type |

The `patientId` column of the Patients view and the `sampleId` column of the Samples view stay in sight while you scroll the table to the right, so that you see which patient or which sample a row is.

To find a column, enter text in the Columns pane. The pane then has only the columns whose name, or whose data type or group of data types, contains the text. The search does not compare the case of the letters `A` to `Z`. While the pane has only these columns, the checkbox of a data type or of a group changes only the columns in the pane.

You sort the rows by one column, in ascending order or in descending order. In the Patients view, you can also sort the rows by the number of matching samples. The default order is `patientId` in the Patients view, and `patientId` and then `sampleId` in the Samples view. The table shows the rows in pages.

- If a cell has more than one value, then the ascending order uses the smallest value of the cell, and the descending order uses the largest value of the cell.
- In both orders, the rows that have no value in the column are last.
- The order of text is the order of the Unicode code points. For example, an uppercase letter is before a lowercase letter, and `10` is before `9`. The values of a meta field are text, also if a data entry has a number.
- If two rows have the same value in the column, then the default order decides the order of the two rows. Therefore, a row is on one page only.

## State

| State | Location |
|---|---|
| The conditions, the mode of the condition on data types, whether the condition on the selected patients is active, the sort order, the page, and the number of rows of a page | The URL |
| The columns of each view, the selected patients, and the selected samples | The local storage of the browser |

Therefore, if you open the URL of a view again, then you see the same conditions and the same order. The URL does not reproduce the columns and the two selections. Like the two selections, the columns are the same in every tab of the browser, and the columns stay after you close the browser.

- The URL of a view has the sort order, the page, and the number of rows of a page of both views. Therefore, if you move to the other view and then come back, then the table of the first view is the same as before.
- The columns are not in the URL, because a view can show hundreds of columns, and a web server refuses a request that has a very long URL.
- The browser sends the columns in the body of each request for the result of a view. Therefore, the first response of a view has no result, and the view shows the result after the scripts of the page run.
- A web server refuses a request that has a very long URL, so the length of the URL limits the number of values in the conditions.
- If the request for the result of a view fails, then the view shows the failure. Unless the URL is too long, the view also offers to remove the stored columns of the view and to ask for the result again, because a column can make the request fail each time, and you cannot correct the local storage as you correct a URL.
- If a URL has a page after the last page, then the view shows the last page. The number of rows changes with the data and with the selected patients, so a saved URL can have such a page.
- If a URL has a condition or a sort order that the data in the database file do not have, then the view shows an error and does not show a result. For example, a load command with another config file removes a field after you saved the URL. If the view ignored the condition, then the counts would belong to other conditions than the conditions in the URL.
- If the local storage has a column that the data in the database file do not have, then the view does not show the column, and the view shows no error. You cannot correct the local storage as you correct a URL.
- The local storage of a browser has a maximum size. If the columns or the IDs do not fit, then the stored state does not change, and the view shows a message.

## TSV export

Each view exports the result as TSV. The web server creates the TSV. The web server reads the rows from the database file in parts, and sends each part before the web server reads the next part. Therefore, an export of all rows does not have to fit in the memory of the web server.

The browser asks for the TSV with a form, and the browser saves the response as a file. Therefore, an export of all rows does not have to fit in the memory of the page either. If a script of the page asked for the TSV, then the page would have the whole TSV in its memory before the page could save a file.

- The TSV has all rows that match the conditions. The TSV is not limited to the current page.
- In each view, you can also export only the selected rows. This TSV has every selected row, including a row that does not match the current conditions.
- The rows are in the current sort order.
- The TSV has the columns that you chose for the table. The TSV of the Patients view does not have the number of matching samples. The first line has the `id` values of the config file, and a name for the number could be the same as the `id` of a field.
- The file is UTF-8 text, and each line ends with a line feed. The file starts with a byte order mark (BOM). With the BOM, a spreadsheet program reads the file as UTF-8. Without the BOM, some spreadsheet programs read the file in another encoding, and text that is not ASCII is wrong.
- The first line has the IDs of the columns, not the labels: the `id` of a field, the `id` of a data type, or `<id of the data type>: <meta field>`.
- A cell of a data availability column is `true` or `false`.
- If a cell has no value, then the cell is empty.
- If a cell has more than one value, then the cell has each different value one time, in ascending order, joined with `, `.
- The web server replaces each tab character, each line feed, and each carriage return in a cell with one space. Therefore, one line of the file is one row, and a tab character always starts a new column. Quotation marks around the cell are not enough, because a program that only splits the file at these characters does not read quotation marks.
- If a cell starts with `=`, `+`, `-`, or `@`, or with the full-width form of one of these characters, also after white space or the character U+0000, then the web server puts `'` before the cell. Without the `'`, a spreadsheet program can run the cell as a formula. A cell that is a number, or numbers joined with `, `, does not change, because a program that reads the file needs the numbers.
- If a cell has a quotation mark (`"`), then the web server puts the cell in quotation marks, and writes each quotation mark of the cell two times. Without this rule, many programs read a quotation mark as the start of a cell with more than one line, and rows disappear.
- The web server applies the last three rules in this order, also to the first line.
