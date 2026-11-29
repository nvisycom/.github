#!/usr/bin/env node
/**
 * Create or correct the labels in labels.yml in every public, unarchived
 * repository of the organization. Never deletes a label.
 *
 * Environment: see github.ts. The token needs issues read/write on the
 * repositories.
 */
import { readFile } from "node:fs/promises";
import { parse as parseYaml } from "yaml";
import { DRY_RUN, github, ORG } from "./github.ts";

interface Label {
	name: string;
	color: string;
	description: string;
}

/** The labels in labels.yml, rejecting any entry GitHub would refuse. */
function parse(text: string): Label[] {
	const labels: unknown = parseYaml(text);
	if (!Array.isArray(labels)) throw new Error("labels.yml: expected a list");
	for (const label of labels) {
		const { name, color, description } = label ?? {};
		// A colour YAML reads as a number (123456, 1e5000) must be quoted.
		if (
			typeof name !== "string" ||
			typeof color !== "string" ||
			!/^[0-9a-f]{6}$/.test(color) ||
			typeof description !== "string"
		) {
			throw new Error(`labels.yml: invalid label ${JSON.stringify(label)}`);
		}
	}
	return labels as Label[];
}

const wanted = parse(await readFile("labels.yml", "utf8"));
const repos = (
	await github.paginate(github.rest.repos.listForOrg, {
		org: ORG,
		type: "public",
		per_page: 100,
	})
).filter((repo) => !repo.archived);

for (const repo of repos) {
	const target = { owner: ORG, repo: repo.name };
	const have = new Map(
		(
			await github.paginate(github.rest.issues.listLabelsForRepo, {
				...target,
				per_page: 100,
			})
		).map((label) => [label.name.toLowerCase(), label]),
	);
	for (const label of wanted) {
		const current = have.get(label.name.toLowerCase());
		if (!current) {
			if (!DRY_RUN)
				await github.rest.issues.createLabel({ ...target, ...label });
			console.log(
				`${repo.name}: ${DRY_RUN ? "would create" : "created"} ${label.name}`,
			);
		} else if (
			current.color !== label.color ||
			(current.description ?? "") !== label.description
		) {
			if (!DRY_RUN) {
				await github.rest.issues.updateLabel({
					...target,
					name: current.name,
					color: label.color,
					description: label.description,
				});
			}
			console.log(
				`${repo.name}: ${DRY_RUN ? "would update" : "updated"} ${label.name}`,
			);
		}
	}
}

console.log(
	`${DRY_RUN ? "checked" : "synced"} ${wanted.length} labels across ${repos.length} public repositories`,
);
