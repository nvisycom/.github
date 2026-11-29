/**
 * The GitHub client and settings both scripts share. Octokit's defaults retry
 * transient failures and wait out primary and secondary rate limits.
 *
 * Environment:
 *   GH_TOKEN  token the scripts act as (falls back to GITHUB_TOKEN)
 *   ORG       organization login (default: nvisycom)
 *   DRY_RUN   "1" to report changes without making them
 */
import { Octokit } from "octokit";

const token = process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN;
if (!token) {
	console.error("GH_TOKEN is not set");
	process.exit(1);
}

export const ORG = process.env.ORG ?? "nvisycom";
export const DRY_RUN = process.env.DRY_RUN === "1";
export const github = new Octokit({ auth: token });
