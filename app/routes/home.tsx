import { redirect } from "react-router"

/** The main use of the app starts in the Patients view, so the first page is the Patients view. */
export function loader() {
  return redirect("/patients")
}
