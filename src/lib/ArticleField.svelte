<script lang="ts">
	import { onDestroy, tick } from 'svelte';

	interface Suggestion {
		title: string;
		key?: string;
		description?: string;
	}

	let {
		kind,
		selected = $bindable(''),
		highlightHref
	}: { kind: 'start' | 'end'; selected?: string; highlightHref?: string } = $props();

	let query = $state('');
	let suggestions = $state<Suggestion[]>([]);
	let open = $state(false);
	let searching = $state(false);
	let pending = $state<'verify' | 'random' | null>(null);
	let message = $state('');
	let articleKey = $state('');
	let input: HTMLInputElement;
	let menu = $state<HTMLUListElement>();
	let timer: ReturnType<typeof setTimeout> | undefined;
	let request: AbortController | undefined;

	function cancelRequest() {
		clearTimeout(timer);
		request?.abort();
		searching = false;
		pending = null;
	}

	onDestroy(cancelRequest);

	function edit(event: Event) {
		cancelRequest();
		query = (event.currentTarget as HTMLInputElement).value;
		selected = '';
		suggestions = [];
		message = '';
		open = Boolean(query.trim());
		if (!open) return;

		searching = true;
		const controller = new AbortController();
		request = controller;
		timer = setTimeout(async () => {
			try {
				const response = await fetch(`/api/search?q=${encodeURIComponent(query.trim())}&limit=10`, {
					signal: controller.signal
				});
				if (!response.ok) throw new Error();
				const { pages } = await response.json();
				if (!controller.signal.aborted) suggestions = pages ?? [];
			} catch {
				if (!controller.signal.aborted) {
					message = 'Could not search Wikipedia. Edit the title to try again.';
					open = false;
				}
			} finally {
				if (!controller.signal.aborted) searching = false;
			}
		}, 300);
	}

	async function pick(suggestion?: Suggestion) {
		cancelRequest();
		open = false;
		message = '';
		pending = suggestion ? 'verify' : 'random';
		const controller = new AbortController();
		request = controller;
		const isStart = kind === 'start';

		try {
			if (suggestion) {
				const response = await fetch(
					`/api/verify?title=${encodeURIComponent(suggestion.title)}&start=${isStart}`,
					{ signal: controller.signal }
				);
				if (!response.ok) throw new Error();
				const { exists } = await response.json();
				if (controller.signal.aborted) return;
				if (!exists) {
					message = isStart
						? 'This article has no outgoing links in the graph.'
						: 'This article has no incoming links in the graph.';
					return;
				}
				query = selected = suggestion.title;
				articleKey = suggestion.key ?? '';
			} else {
				const response = await fetch(`/api/random?start=${isStart}`, {
					signal: controller.signal
				});
				if (!response.ok) throw new Error();
				const title = await response.json();
				if (controller.signal.aborted) return;
				if (typeof title !== 'string' || !title) throw new Error();
				query = selected = title;
				articleKey = '';
			}
			suggestions = [];
		} catch {
			if (!controller.signal.aborted) {
				message = suggestion
					? 'Could not verify this article. Try selecting it again.'
					: 'Could not pick a random article. Try again.';
			}
		} finally {
			if (!controller.signal.aborted) pending = null;
		}
	}

	async function inputKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') open = false;
		if (event.key !== 'ArrowDown' || !suggestions.length) return;
		event.preventDefault();
		open = true;
		await tick();
		menu?.querySelector('button')?.focus();
	}

	function suggestionKeydown(event: KeyboardEvent) {
		const option = event.currentTarget as HTMLButtonElement;
		if (event.key === 'Escape') {
			input.focus();
			open = false;
		}
		if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
			event.preventDefault();
			const item = option.parentElement;
			const next =
				event.key === 'ArrowUp' ? item?.previousElementSibling : item?.nextElementSibling;
			if (next) next.querySelector('button')?.focus();
			else if (event.key === 'ArrowUp') input.focus();
		}
	}
</script>

<div
	class="field"
	onfocusout={(event) => {
		if (!event.currentTarget.contains(event.relatedTarget as Node | null)) open = false;
	}}
>
	<label for={`${kind}-article`}>{kind === 'start' ? 'Start article' : 'Target article'}</label>
	<div class="controls">
		<input
			bind:this={input}
			id={`${kind}-article`}
			type="search"
			autocomplete="off"
			placeholder="Search Wikipedia"
			value={query}
			aria-describedby={`${kind}-status`}
			oninput={edit}
			onfocus={() => (open = !selected && (searching || suggestions.length > 0))}
			onkeydown={inputKeydown}
		/>
		<button
			class="random"
			type="button"
			aria-label={`Pick a random ${kind === 'start' ? 'start' : 'target'} article`}
			disabled={pending !== null}
			onclick={() => pick()}
		>
			{pending === 'random' ? 'Picking…' : 'Random'}
		</button>
		{#if open}
			{#if searching}
				<p class="dropdown hint" role="status">Searching Wikipedia…</p>
			{:else if suggestions.length}
				<ul class="dropdown" bind:this={menu} aria-label="Article suggestions">
					{#each suggestions as suggestion}
						<li>
							<button
								type="button"
								onclick={() => {
									input.focus();
									void pick(suggestion);
								}}
								onkeydown={suggestionKeydown}
							>
								<strong>{suggestion.title}</strong>
								{#if suggestion.description}<small>{suggestion.description}</small>{/if}
							</button>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="dropdown hint" role="status">No articles found.</p>
			{/if}
		{/if}
	</div>
	<div class="field-status" id={`${kind}-status`}>
		{#if message}
			<p role="alert">{message}</p>
		{:else if pending === 'verify'}
			<span role="status">Checking article…</span>
		{:else if selected}
			<a
				href={highlightHref ??
					`https://en.wikipedia.org/wiki/${encodeURIComponent(articleKey || selected.replaceAll(' ', '_'))}`}
				data-sveltekit-reload
				target="_blank"
				rel="noopener noreferrer"
				aria-label={highlightHref
					? `Open ${selected} and highlight the next link on Wikipedia in a new tab`
					: `Open ${selected} on Wikipedia in a new tab`}
				>{highlightHref ? 'View article with next link highlighted' : 'View article'}
				<span aria-hidden="true">↗︎</span></a
			>
		{/if}
	</div>
</div>

<style>
	.field {
		min-width: 0;
	}
	label {
		display: block;
		margin-bottom: 0.5rem;
		font-weight: 650;
		font-size: 0.9375rem;
	}
	.controls {
		position: relative;
		display: flex;
		gap: 0.5rem;
	}
	input,
	.random {
		min-height: 2.875rem;
		border: 1px solid var(--line);
		border-radius: 0.5rem;
		background: var(--surface);
	}
	input {
		min-width: 0;
		flex: 1;
		padding: 0.625rem 0.75rem;
	}
	input::placeholder {
		color: var(--muted);
	}
	.random {
		flex: none;
		padding: 0 0.75rem;
		font-size: 0.875rem;
		font-weight: 600;
	}
	.random:hover:not(:disabled),
	.dropdown button:hover {
		background: var(--wash);
	}
	.random:disabled {
		opacity: 0.65;
	}
	.dropdown {
		position: absolute;
		z-index: 2;
		top: calc(100% + 0.375rem);
		inset-inline: 0;
		max-height: 17rem;
		overflow: auto;
		border: 1px solid var(--line);
		border-radius: 0.5rem;
		background: var(--surface);
		box-shadow: 0 0.5rem 1.25rem rgb(17 34 66 / 12%);
	}
	.dropdown li + li {
		border-top: 1px solid var(--line);
	}
	.dropdown button {
		display: block;
		width: 100%;
		padding: 0.65rem 0.75rem;
		text-align: left;
		overflow-wrap: anywhere;
	}
	.dropdown button:focus-visible {
		outline-offset: -3px;
	}
	.dropdown strong {
		font-weight: 650;
	}
	.dropdown small {
		display: block;
		color: var(--muted);
		font-size: 0.8125rem;
	}
	.hint {
		padding: 0.65rem 0.75rem;
		color: var(--muted);
	}
	.field-status {
		margin-top: 0.5rem;
		min-height: 1.25rem;
		color: var(--muted);
		font-size: 0.875rem;
	}
	.field-status p {
		color: var(--error);
	}
	.field-status a {
		color: var(--link);
	}
	.field-status a:hover {
		text-decoration: underline;
	}
</style>
