<script lang="ts">
	import ArticleField from '$lib/ArticleField.svelte';

	interface PathEntry {
		title: string;
		url: string;
	}

	let start = $state('');
	let end = $state('');
	let loading = $state(false);
	let result = $state<{ start: string; end: string; paths: PathEntry[][]; time?: number }>();
	let error = $state('');
	const firstPath = $derived(
		result?.start === start && result?.end === end ? result?.paths[0] : undefined
	);

	function stepHref(entry: PathEntry, next?: PathEntry) {
		return next
			? `/api/open-article?${new URLSearchParams({ from: entry.url, to: next.url })}`
			: `https://en.wikipedia.org/wiki/${entry.url}`;
	}

	async function solve(event: SubmitEvent) {
		event.preventDefault();
		if (loading || !start || !end) return;

		const pair = { start, end };
		error = '';
		result = undefined;
		loading = true;

		try {
			const response = await fetch(`/api/solve?${new URLSearchParams(pair)}`);
			if (!response.ok) {
				const body = await response.json().catch(() => null);
				throw new Error(body?.message || 'Could not find a path. Try again.');
			}
			const data = await response.json();
			result = { ...pair, paths: data.paths ?? [], time: data.time };
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not find a path. Try again.';
		} finally {
			loading = false;
		}
	}
</script>

<svelte:head>
	<title>Wikipedia Race Solver</title>
	<meta name="description" content="Find the shortest link path between two Wikipedia articles." />
</svelte:head>

<main class="shell">
	<header>
		<h1>Wikipedia Race Solver</h1>
		<p>Find the shortest link path between two Wikipedia articles.</p>
	</header>

	<form onsubmit={solve} aria-label="Find a Wikipedia path">
		<div class="fields">
			<ArticleField
				kind="start"
				bind:selected={start}
				highlightHref={firstPath?.[1] ? stepHref(firstPath[0], firstPath[1]) : undefined}
			/>
			<ArticleField kind="end" bind:selected={end} />
		</div>
		<div class="actions">
			<button class="solve" type="submit" disabled={loading || !start || !end}>
				{loading ? 'Finding path…' : 'Find shortest path'}
			</button>
			{#if !start || !end}
				<p>Choose an article for each field.</p>
			{/if}
		</div>
	</form>

	<div aria-live="polite" aria-busy={loading}>
		{#if error}
			<p class="notice error">{error}</p>
		{:else if result?.paths.length}
			<section class="results" aria-labelledby="path-heading">
				<div class="result-heading">
					<h2 id="path-heading">
						{result.paths.length === 1 ? 'Shortest path' : 'Shortest paths'}
					</h2>
					{#if result.time !== undefined}<span>{result.time.toLocaleString()} ms</span>{/if}
				</div>
				{#each result.paths as path, index}
					<div class="path">
						<p class="hop-count">
							{#if result.paths.length > 1}Path {index + 1} ·
							{/if}
							{path.length - 1}
							{path.length === 2 ? 'hop' : 'hops'}
						</p>
						<ol>
							{#each path as entry, step}
								<li>
									<span
										class="marker"
										class:endpoint={step === 0 || step === path.length - 1}
										aria-hidden="true"
									></span>
									<div>
										{#if step === 0}<small>Start</small>{:else if step === path.length - 1}<small
												>Target</small
											>{/if}
										<a
											href={stepHref(entry, path[step + 1])}
											data-sveltekit-reload
											target="_blank"
											rel="noopener noreferrer"
										>
											{entry.title} <span aria-hidden="true">↗︎</span>
										</a>
									</div>
								</li>
							{/each}
						</ol>
					</div>
				{/each}
			</section>
		{:else if result}
			<p class="notice">
				No path found from <strong>{result.start}</strong> to <strong>{result.end}</strong>.
			</p>
		{/if}
	</div>
</main>

<style>
	.shell {
		--surface: #fff;
		--ink: #1c2b45;
		--muted: #51617a;
		--line: #c6d3e5;
		--wash: #eef4fb;
		--link: #244e9e;
		--error: #a02932;
		min-height: 100vh;
		padding: clamp(3rem, 9vh, 6rem) max(1.125rem, calc((100% - 48rem) / 2)) 3rem;
		background: var(--wash);
		color: var(--ink);
		color-scheme: light;
	}
	header {
		margin-bottom: 1.875rem;
	}
	h1,
	h2 {
		font-family: Georgia, 'Times New Roman', serif;
		line-height: 1.12;
	}
	h1 {
		font-size: clamp(2.4rem, 6vw, 4rem);
		letter-spacing: -0.045em;
	}
	header p {
		margin-top: 0.75rem;
		color: var(--muted);
	}
	form,
	.results,
	.notice {
		border: 1px solid var(--line);
		border-radius: 0.75rem;
		background: var(--surface);
		padding: clamp(1rem, 4vw, 1.625rem);
	}
	.fields {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 1rem 1.25rem;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.75rem 1rem;
		margin-top: 1rem;
	}
	.actions p,
	.result-heading span,
	.hop-count,
	small {
		color: var(--muted);
		font-size: 0.875rem;
	}
	.solve {
		min-height: 2.875rem;
		border-radius: 0.5rem;
		padding: 0.625rem 1rem;
		background: #244e9e;
		color: #fff;
		font-weight: 650;
	}
	.solve:hover:not(:disabled) {
		background: #1b3b79;
	}
	.solve:disabled {
		background: var(--wash);
		color: var(--muted);
		cursor: default;
	}
	.shell :global(:focus-visible) {
		outline: 2px solid var(--link);
		outline-offset: 2px;
	}
	.results,
	.notice {
		margin-top: 1rem;
		overflow-wrap: anywhere;
	}
	.notice.error {
		color: var(--error);
	}
	.result-heading {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: baseline;
		gap: 0.5rem;
	}
	h2 {
		font-size: 1.75rem;
	}
	.hop-count {
		margin-top: 0.375rem;
	}
	.path + .path {
		border-top: 1px solid var(--line);
		margin-top: 1rem;
		padding-top: 0.75rem;
	}
	ol {
		list-style: none;
		margin-top: 1rem;
	}
	li {
		position: relative;
		display: grid;
		grid-template-columns: 1rem minmax(0, 1fr);
		gap: 0.625rem;
		padding: 0.375rem 0 0.875rem;
	}
	li:last-child {
		padding-bottom: 0.25rem;
	}
	li:not(:last-child)::before {
		content: '';
		position: absolute;
		left: calc(0.5rem - 1px);
		top: 1rem;
		bottom: -1rem;
		border-left: 2px solid var(--line);
	}
	.marker {
		position: relative;
		margin: 0.375rem auto 0;
		height: 0.65rem;
		width: 0.65rem;
		border: 2px solid var(--link);
		border-radius: 50%;
		background: var(--surface);
	}
	.marker.endpoint {
		background: var(--link);
	}
	small {
		display: block;
	}
	li a {
		color: var(--link);
		font-weight: 650;
	}
	li a:hover {
		text-decoration: underline;
	}
	li a span {
		color: var(--muted);
		font-size: 0.875em;
	}

	@media (max-width: 36rem) {
		.fields {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	@media (prefers-color-scheme: dark) {
		.shell {
			--surface: #1b2435;
			--ink: #eef4ff;
			--muted: #afbdd3;
			--line: #465873;
			--wash: #131c2c;
			--link: #a6c6ff;
			--error: #ffadb1;
			color-scheme: dark;
		}
	}
</style>
