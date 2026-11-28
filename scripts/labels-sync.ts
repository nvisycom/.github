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

interface Label {
	name: string;
	color: string;
	description: string;
}

interface Repository {
	name: string;
	archived: boolean;
}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
	const response = await fetch(`https://api.github.com${path}`, {
		...init,
		headers: {
			authorization: `Bearer ${TOKEN}`,
			accept: "application/vnd.github+json",
			"content-type": "application/json",
			"user-agent": "nvisycom-labels-sync",
		},
	});
	if (!response.ok) {
		throw new Error(
			`${init.method ?? "GET"} ${path}: ${response.status} ${await response.text()}`,
		);
	}
	return (await response.json()) as T;
}

/** Every item of a paginated list endpoint, 100 per page. */
async function all<T>(path: string): Promise<T[]> {
	const items: T[] = [];
	const separator = path.includes("?") ? "&" : "?";
	for (let page = 1; ; page++) {
		const batch = await api<T[]>(
			`${path}${separator}per_page=100&page=${page}`,
		);
		items.push(...batch);
		if (batch.length < 100) return items;
	}
}

/** labels.yml is a flat list of name/color/description, so parse it by hand. */
function parse(text: string): Label[] {
	const labels: Partial<Label>[] = [];
	for (const line of text.split("\n")) {
		const m = line.match(/^\s*-?\s*(name|color|description):\s*(.*)$/);
		if (!m) continue;
		const key = m[1] as keyof Label;
		if (key === "name") labels.push({});
		const label = labels.at(-1);
		if (!label) throw new Error(`labels.yml: "${key}" before any "name"`);
		label[key] = m[2].trim();
	}
	for (const label of labels) {
		if (!label.name || !label.color || label.description === undefined) {
			throw new Error(`labels.yml: incomplete label ${JSON.stringify(label)}`);
		}
	}
	return labels as Label[];
}

const wanted = parse(await readFile("labels.yml", "utf8"));
const repos = (await all<Repository>(`/orgs/${ORG}/repos?type=public`)).filter(
	(repo) => !repo.archived,
);

for (const repo of repos) {
	const have = new Map(
		(await all<Label>(`/repos/${ORG}/${repo.name}/labels`)).map((l) => [
			l.name.toLowerCase(),
			l,
		]),
	);
	for (const label of wanted) {
		const current = have.get(label.name.toLowerCase());
		if (!current) {
			if (!DRY_RUN) {
				await api(`/repos/${ORG}/${repo.name}/labels`, {
					method: "POST",
					body: JSON.stringify(label),
				});
			}
			console.log(
				`${repo.name}: ${DRY_RUN ? "would create" : "created"} ${label.name}`,
			);
		} else if (
			current.color !== label.color ||
			(current.description ?? "") !== label.description
		) {
			if (!DRY_RUN) {
				await api(
					`/repos/${ORG}/${repo.name}/labels/${encodeURIComponent(current.name)}`,
					{
						method: "PATCH",
						body: JSON.stringify({
							color: label.color,
							description: label.description,
						}),
					},
				);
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
