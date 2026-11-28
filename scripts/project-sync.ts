#!/usr/bin/env node
/**
 * Keep the "Nvisy OSS" project in step with the organization's open-source
 * repositories: every open issue and pull request in a public, unarchived
 * repository is added to the project if it is not there yet. Pull requests
 * opened by bots (Dependabot and the like) are left out.
 *
 * New issues and pull requests are normally added the moment they open, by the
 * reusable project-add workflow each repository calls. This sync is the
 * backfill: it catches anything that path missed, and new repositories before
 * they get their caller. Adding an item already on the project changes
 * nothing, so it is safe to run as often as needed. Status after that is the
 * project's own built-in workflows' job (item added, closed, merged).
 *
 * Environment:
 *   GH_TOKEN        token with read/write on organization projects and read
 *                   access to issues and pull requests
 *   ORG             organization login (default: nvisycom)
 *   PROJECT_NUMBER  project number (default: 7)
 *   DRY_RUN         "1" to report what would be added without adding it
 */

const ORG = process.env.ORG ?? "nvisycom";
const PROJECT_NUMBER = Number(process.env.PROJECT_NUMBER ?? 7);
const DRY_RUN = process.env.DRY_RUN === "1";
const TOKEN = process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN;

if (!TOKEN) {
	console.error("GH_TOKEN is not set");
	process.exit(1);
}

interface PageInfo {
	hasNextPage: boolean;
	endCursor: string | null;
}

interface Connection<T> {
	pageInfo: PageInfo;
	nodes: T[];
}

interface Work {
	id: string;
	number: number;
	title: string;
	author: { __typename: string; login: string } | null;
}

type Kind = "issues" | "pullRequests";

async function graphql<T>(
	query: string,
	variables: Record<string, unknown> = {},
): Promise<T> {
	const response = await fetch("https://api.github.com/graphql", {
		method: "POST",
		headers: {
			authorization: `Bearer ${TOKEN}`,
			"content-type": "application/json",
			"user-agent": "nvisycom-project-sync",
		},
		body: JSON.stringify({ query, variables }),
	});
	const body = (await response.json()) as { data: T; errors?: unknown };
	if (!response.ok || body.errors) {
		throw new Error(JSON.stringify(body.errors ?? body, null, 2));
	}
	return body.data;
}

/** The project's id and the ids of everything already on it. */
async function projectItems(): Promise<{
	projectId: string;
	ids: Set<string>;
}> {
	const ids = new Set<string>();
	let projectId = "";
	let after: string | null = null;
	do {
		const data: {
			organization: {
				projectV2: {
					id: string;
					items: Connection<{ content: { id?: string } | null }>;
				};
			};
		} = await graphql(
			`query($org: String!, $number: Int!, $after: String) {
				organization(login: $org) {
					projectV2(number: $number) {
						id
						items(first: 100, after: $after) {
							pageInfo { hasNextPage endCursor }
							nodes { content { ... on Issue { id } ... on PullRequest { id } } }
						}
					}
				}
			}`,
			{ org: ORG, number: PROJECT_NUMBER, after },
		);
		const project = data.organization.projectV2;
		projectId = project.id;
		for (const item of project.items.nodes) {
			if (item.content?.id) ids.add(item.content.id);
		}
		after = project.items.pageInfo.hasNextPage
			? project.items.pageInfo.endCursor
			: null;
	} while (after);
	return { projectId, ids };
}

/** Public, unarchived repositories of the organization. */
async function publicRepositories(): Promise<string[]> {
	const names: string[] = [];
	let after: string | null = null;
	do {
		const data: {
			organization: { repositories: Connection<{ name: string }> };
		} = await graphql(
			`query($org: String!, $after: String) {
				organization(login: $org) {
					repositories(first: 100, after: $after, privacy: PUBLIC, isArchived: false) {
						pageInfo { hasNextPage endCursor }
						nodes { name }
					}
				}
			}`,
			{ org: ORG, after },
		);
		const page = data.organization.repositories;
		names.push(...page.nodes.map((repo) => repo.name));
		after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
	} while (after);
	return names;
}

/** Open issues and pull requests in one repository, without bot PRs. */
async function openWork(repo: string): Promise<Work[]> {
	const found: Work[] = [];
	for (const kind of ["issues", "pullRequests"] as Kind[]) {
		let after: string | null = null;
		do {
			const data: { repository: Record<Kind, Connection<Work>> } =
				await graphql(
					`query($org: String!, $repo: String!, $after: String) {
						repository(owner: $org, name: $repo) {
							${kind}(first: 100, after: $after, states: OPEN) {
								pageInfo { hasNextPage endCursor }
								nodes { id number title author { __typename login } }
							}
						}
					}`,
					{ org: ORG, repo, after },
				);
			const page = data.repository[kind];
			for (const node of page.nodes) {
				const bot = node.author?.__typename === "Bot";
				if (kind === "pullRequests" && bot) continue;
				found.push(node);
			}
			after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
		} while (after);
	}
	return found;
}

const { projectId, ids } = await projectItems();
const repos = await publicRepositories();
let added = 0;

for (const repo of repos) {
	for (const item of await openWork(repo)) {
		if (ids.has(item.id)) continue;
		const label = `${repo}#${item.number} ${item.title}`;
		if (DRY_RUN) {
			console.log(`would add ${label}`);
		} else {
			await graphql(
				`mutation($project: ID!, $content: ID!) {
					addProjectV2ItemById(input: { projectId: $project, contentId: $content }) { item { id } }
				}`,
				{ project: projectId, content: item.id },
			);
			console.log(`added ${label}`);
		}
		added++;
	}
}

console.log(
	`${DRY_RUN ? "would add" : "added"} ${added} item(s) across ${repos.length} public repositories`,
);
