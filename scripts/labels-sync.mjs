#!/usr/bin/env node
/**
 * Create or correct the labels in labels.yml in every public, unarchived
 * repository of the organization. Never deletes a label.
 *
 * Environment: GH_TOKEN (issues read/write on the repositories), ORG, and
 * DRY_RUN="1" to report the changes without making them.
 */
import { readFile } from "node:fs/promises";

const ORG = process.env.ORG ?? "nvisycom";
const TOKEN = process.env.GH_TOKEN;
const DRY_RUN = process.env.DRY_RUN === "1";
if (!TOKEN) {
	console.error("GH_TOKEN is not set");
	process.exit(1);
}

async function api(path, init = {}) {
	const response = await fetch(`https://api.github.com${path}`, {
		...init,
		headers: {
			authorization: `Bearer ${TOKEN}`,
			accept: "application/vnd.github+json",
			"content-type": "application/json",
			"user-agent": "nvisycom-labels-sync",
		},
	});
	if (!response.ok && response.status !== 404) {
		throw new Error(`${init.method ?? "GET"} ${path}: ${response.status} ${await response.text()}`);
	}
	return response.status === 404 ? null : response.json();
}

/** labels.yml is a flat list of name/color/description, so parse it by hand. */
function parse(text) {
	const labels = [];
	for (const line of text.split("\n")) {
		const m = line.match(/^\s*-?\s*(name|color|description):\s*(.*)$/);
		if (!m) continue;
		if (m[1] === "name") labels.push({});
		labels[labels.length - 1][m[1]] = m[2].trim();
	}
	return labels;
}

const wanted = parse(await readFile("labels.yml", "utf8"));
const repos = (await api(`/orgs/${ORG}/repos?type=public&per_page=100`)).filter(
	(repo) => !repo.archived,
);

for (const repo of repos) {
	const have = new Map(
		(await api(`/repos/${ORG}/${repo.name}/labels?per_page=100`)).map((l) => [
			l.name.toLowerCase(),
			l,
		]),
	);
	for (const label of wanted) {
		const current = have.get(label.name.toLowerCase());
		if (!current) {
			if (!DRY_RUN) await api(`/repos/${ORG}/${repo.name}/labels`, {
				method: "POST",
				body: JSON.stringify(label),
			});
			console.log(`${repo.name}: ${DRY_RUN ? "would create" : "created"} ${label.name}`);
		} else if (current.color !== label.color || (current.description ?? "") !== label.description) {
			if (!DRY_RUN) await api(`/repos/${ORG}/${repo.name}/labels/${encodeURIComponent(current.name)}`, {
				method: "PATCH",
				body: JSON.stringify({ color: label.color, description: label.description }),
			});
			console.log(`${repo.name}: ${DRY_RUN ? "would update" : "updated"} ${label.name}`);
		}
	}
}
