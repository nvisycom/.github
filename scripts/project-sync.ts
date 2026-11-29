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
 * they get their caller. Each open item is checked against the projects it
 * is on, archived entries included, so the cost grows with open work rather
 * than with the project's history, and an item archived by hand is not
 * brought back. Safe to run as often as needed. Status after that is the
 * project's own built-in workflows' job (item added, closed, merged).
 *
 * Environment: see github.ts, plus PROJECT_NUMBER (default: 7). The token
 * needs read/write on organization projects and read access to issues and
 * pull requests.
 */
import { DRY_RUN, github, ORG } from "./github.ts";

const PROJECT_NUMBER = Number(process.env.PROJECT_NUMBER ?? 7);

interface Work {
	id: string;
	number: number;
	title: string;
	author: { __typename: string } | null;
	/** Projects the item is on, archived ones included. */
	projectItems: { nodes: { project: { id: string } }[] };
}

/** The project's node id, which the add mutation needs. */
async function projectId(): Promise<string> {
	const data = await github.graphql<{
		organization: { projectV2: { id: string } };
	}>(
		`query($org: String!, $number: Int!) {
			organization(login: $org) { projectV2(number: $number) { id } }
		}`,
		{ org: ORG, number: PROJECT_NUMBER },
	);
	return data.organization.projectV2.id;
}

/** Public, unarchived repositories of the organization. */
async function publicRepositories(): Promise<string[]> {
	const data = await github.graphql.paginate<{
		organization: { repositories: { nodes: { name: string }[] } };
	}>(
		`query($org: String!, $cursor: String) {
			organization(login: $org) {
				repositories(first: 100, after: $cursor, privacy: PUBLIC, isArchived: false) {
					pageInfo { hasNextPage endCursor }
					nodes { name }
				}
			}
		}`,
		{ org: ORG },
	);
	return data.organization.repositories.nodes.map((repo) => repo.name);
}

/** Open issues and pull requests in one repository, without bot PRs. */
async function openWork(repo: string): Promise<Work[]> {
	const found: Work[] = [];
	for (const kind of ["issues", "pullRequests"] as const) {
		const data = await github.graphql.paginate<{
			repository: Record<typeof kind, { nodes: Work[] }>;
		}>(
			`query($org: String!, $repo: String!, $cursor: String) {
				repository(owner: $org, name: $repo) {
					${kind}(first: 100, after: $cursor, states: OPEN) {
						pageInfo { hasNextPage endCursor }
						nodes {
							id number title author { __typename }
							projectItems(first: 20) { nodes { project { id } } }
						}
					}
				}
			}`,
			{ org: ORG, repo },
		);
		for (const node of data.repository[kind].nodes) {
			if (kind === "pullRequests" && node.author?.__typename === "Bot")
				continue;
			found.push(node);
		}
	}
	return found;
}

const project = await projectId();
const repos = await publicRepositories();
let added = 0;

for (const repo of repos) {
	for (const item of await openWork(repo)) {
		const onProject = item.projectItems.nodes.some(
			(entry) => entry.project.id === project,
		);
		if (onProject) continue;
		const label = `${repo}#${item.number} ${item.title}`;
		if (DRY_RUN) {
			console.log(`would add ${label}`);
		} else {
			await github.graphql(
				`mutation($project: ID!, $content: ID!) {
					addProjectV2ItemById(input: { projectId: $project, contentId: $content }) { item { id } }
				}`,
				{ project, content: item.id },
			);
			console.log(`added ${label}`);
		}
		added++;
	}
}

console.log(
	`${DRY_RUN ? "would add" : "added"} ${added} item(s) across ${repos.length} public repositories`,
);
