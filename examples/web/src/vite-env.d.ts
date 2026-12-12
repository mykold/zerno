interface ImportMetaEnv {
  readonly ENVIRONMENT: "production" | "development"
  readonly BUILD_VERSION: string
  readonly BUILD_DATE: number /* ms */
}
