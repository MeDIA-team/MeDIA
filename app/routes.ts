import { type RouteConfig, index, route } from "@react-router/dev/routes"

export default [
  index("routes/home.tsx"),
  route("patients", "routes/patients.tsx"),
  route("samples", "routes/samples.tsx"),
  route("result/:view", "routes/result.ts"),
  route("values", "routes/values.ts"),
  route("matching-ids/:view", "routes/matching-ids.ts"),
  route("tsv/:view", "routes/tsv.ts"),
] satisfies RouteConfig
