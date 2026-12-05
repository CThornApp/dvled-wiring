/* connectION core — ES-module entry for Node and Cloudflare Workers (bundled by wrangler/esbuild).
 * Re-exports the app's existing engines unchanged (js/*.js are UMD files: CommonJS here, window globals in the app).
 * Samsung (js/samsung.js) and Absen (js/calc.js) stay separate modules; js/engine.js dispatches by cabinet brand. */
import Engine from "../js/engine.js";
import Calc from "../js/calc.js";
import Samsung from "../js/samsung.js";
import Render from "../js/render.js";
import { createPlanner, PlanError, LIMITS } from "./plan.js";
import { buildWiringPdf, pdfText } from "./pdf.js";

const planner = createPlanner({ Engine, Render });
export const { planWall, resolve, listModels, controllersFor } = planner;
export { Engine, Calc, Samsung, Render, PlanError, LIMITS, createPlanner, pdfText };

/* plan → PDF bytes (Uint8Array) */
export function planPdf(plan, opts) {
  return buildWiringPdf(plan.res, Object.assign({ Render, catalogVersion: plan.catalogVersion, reference: plan.input.reference }, opts || {}));
}
export { buildWiringPdf };
