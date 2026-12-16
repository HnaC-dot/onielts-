import type { Instrumentation } from "next";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const [{ validateProductionEnv }, { logInfo, logWarn, logError }] =
      await Promise.all([import("./lib/env"), import("./lib/logger")]);

    const report = validateProductionEnv();
    if (!report.ok) {
      logError("env.validation_failed", undefined, {
        errors: report.errors,
        warnings: report.warnings,
      });
    } else if (report.warnings.length > 0) {
      logWarn("env.validation_warnings", { warnings: report.warnings });
    } else if (report.isProduction) {
      logInfo("env.validation_passed");
    }
  }
}

export const onRequestError: Instrumentation.onRequestError = async (
  error,
  request,
  context
) => {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { logErrorAsync } = await import("./lib/logger");
    await logErrorAsync("next.unhandled_request_error", error, {
      path: request.path,
      method: request.method,
      routerKind: context.routerKind,
      routePath: context.routePath,
      routeType: context.routeType,
    });
  }
};
