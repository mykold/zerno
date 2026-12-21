interface ImportMetaEnv {
  readonly ENVIRONMENT: "production" | "development"
  readonly BUILD_VERSION: string
  readonly BUILD_DATE: number /* ms */
  /** Empty when the build has no git remote */
  readonly REPO_URL: string
}

// Read as they are, the types TypeScript makes of such big files are slow
declare module "lucide-static/icon-nodes.json" {
  const nodes: Record<string, import("lucide-react").IconNode>
  export default nodes
}
declare module "lucide-static/tags.json" {
  const tags: Record<string, string[]>
  export default tags
}
