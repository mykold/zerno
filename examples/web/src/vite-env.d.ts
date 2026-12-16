interface ImportMetaEnv {
  readonly ENVIRONMENT: "production" | "development"
  readonly BUILD_VERSION: string
  readonly BUILD_DATE: number /* ms */
  /** Empty when the build has no git remote */
  readonly REPO_URL: string
}
