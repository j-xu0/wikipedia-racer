<script lang="ts">
  interface Suggestion {
    title: string;
    url?: string;
  description?: string;
  }

  interface PathEntry {
    title: string;
    url: string;
  }

  let startEntry = "";
  let endEntry = "";
  let startSuggestions: Suggestion[] = [];
  let endSuggestions: Suggestion[] = [];
  let showStartSuggestions = false;
  let showEndSuggestions = false;
  let isLoadingStartSuggestions = false;
  let isLoadingEndSuggestions = false;
  // Loading states for randomize buttons
  let isRandomizingStart = false;
  let isRandomizingEnd = false;
  let path: PathEntry[][] | null = null;
  let isLoading = false;
  let error: string | null = null;
  let pathingTime = -1;

  // Variables to store the resolved node names after race solve is called
  let resolvedStartNode = "";
  let resolvedEndNode = "";

  let startEntrySelected = false;
  let endEntrySelected = false;

  // Error toast state
  let showErrorToast = false;
  let errorToastMessage = "";

  // Debounce utility function for async functions
  function debounce<T extends (...args: any[]) => Promise<any>>(func: T, wait: number): T {
    let timeout: ReturnType<typeof setTimeout> | null = null;
    return function executedFunction(...args: Parameters<T>) {
      return new Promise<Awaited<ReturnType<T>>>((resolve, reject) => {
        const later = () => {
          if (timeout) clearTimeout(timeout as any);
          func(...args).then(resolve).catch(reject);
        };
        if (timeout) clearTimeout(timeout as any);
        timeout = setTimeout(later, wait);
      });
    } as T;
  }

  // Function to fetch random entries
  async function fetchRandomEntry(isStart: boolean): Promise<Suggestion | null> {
    try {
      const response = await fetch(`/api/random?start=${isStart}`);
      if (!response.ok) {
        throw new Error('Failed to fetch random entry');
      }
      const data = await response.json();
      return data;
    } catch (error) {
      console.error('Error fetching random entry:', error);
      return null;
    }
  }

  // Function to randomize start entry
  async function randomizeStart() {
    isRandomizingStart = true;
    try {
      const randomEntry = await fetchRandomEntry(true);
      if (randomEntry) {
        startEntry = typeof randomEntry === 'string' ? randomEntry : randomEntry.title;
        startEntrySelected = true;
        showStartSuggestions = false;
        error = null;
      }
    } finally {
      isRandomizingStart = false;
    }
  }

  // Function to randomize end entry
  async function randomizeEnd() {
    isRandomizingEnd = true;
    try {
      const randomEntry = await fetchRandomEntry(false);
      if (randomEntry) {
        endEntry = typeof randomEntry === 'string' ? randomEntry : randomEntry.title;
        endEntrySelected = true;
        showEndSuggestions = false;
        error = null;
      }
    } finally {
      isRandomizingEnd = false;
    }
  }

  // This function will now be called for each input independently
  async function fetchStartSuggestions(query: string): Promise<Suggestion[]> {
    if (query.length < 1) return []; // Don't fetch for empty queries

    const response = await fetch(
      `/api/search?q=${encodeURIComponent(query)}&limit=10`
    )
      .then((response) => response.json())
      .catch((error) => {
        console.error("Error fetching start suggestions:", error);
        return { pages: [] };
      });

    // Map optimized API response to our suggestion format
    return response.pages?.map((page: any) => ({
      title: page.title,
      url: page.key,
      description: page.description
    })) || [];
  }
  async function fetchEndSuggestions(query: string): Promise<Suggestion[]> {
    if (query.length < 1) return []; // Don't fetch for empty queries

    const response = await fetch(
      `/api/search?q=${encodeURIComponent(query)}&limit=10`
    )
      .then((response) => response.json())
      .catch((error) => {
        console.error("Error fetching end suggestions:", error);
        return { pages: [] };
      });

    // Map optimized API response to our suggestion format
    return response.pages?.map((page: any) => ({
      title: page.title,
      url: page.key,
      description: page.description
    })) || [];
  }

  // Function to verify if a node exists in the database via dedicated endpoint
  async function verifyStartingNode(title: string): Promise<boolean> {
    try {
      const response = await fetch(`/api/verify?title=${encodeURIComponent(title)}&start=true`);
      if (!response.ok) return false;
      const data = await response.json();
      return !!data.exists;
    } catch (error) {
      console.error('Error verifying starting node:', error);
      return false;
    }
  }

  // Function to verify if an end node exists (has inbound links)
  async function verifyEndingNode(title: string): Promise<boolean> {
    try {
      const response = await fetch(`/api/verify?title=${encodeURIComponent(title)}&start=false`);
      if (!response.ok) return false;
      const data = await response.json();
      return !!data.exists;
    } catch (error) {
      console.error('Error verifying ending node:', error);
      return false;
    }
  }

  // Function to show error toast
  function displayErrorToast(message: string) {
    errorToastMessage = message;
    showErrorToast = true;
    // Auto-hide after 5 seconds
    setTimeout(() => {
      showErrorToast = false;
      errorToastMessage = "";
    }, 5000);
  }

  // Debounced versions of the fetch functions (300ms delay)
  const debouncedFetchStartSuggestions = debounce(fetchStartSuggestions, 300);
  const debouncedFetchEndSuggestions = debounce(fetchEndSuggestions, 300);
  async function handleInput(event: Event, type: "start" | "end") {
    const target = event.target as HTMLInputElement;
    const query = target.value;
    if (type === "start") {
      startEntry = query;
      startEntrySelected = false;
      if (query.length >= 1) {
        isLoadingStartSuggestions = true;
        showStartSuggestions = true; // Show dropdown immediately when typing
      }
      // Use debounced function to avoid excessive API calls
      debouncedFetchStartSuggestions(query).then(suggestions => {
        startSuggestions = suggestions;
        isLoadingStartSuggestions = false;
        showStartSuggestions = query.length >= 1 && (suggestions.length > 0 || isLoadingStartSuggestions); // Show dropdown when there are suggestions or still loading
      });
    } else {
      // type === 'end'
      endEntry = query;
      endEntrySelected = false;
      if (query.length >= 1) {
        isLoadingEndSuggestions = true;
        showEndSuggestions = true; // Show dropdown immediately when typing
      }
      // Use debounced function to avoid excessive API calls
      debouncedFetchEndSuggestions(query).then(suggestions => {
        endSuggestions = suggestions;
        isLoadingEndSuggestions = false;
        showEndSuggestions = query.length >= 1 && (suggestions.length > 0 || isLoadingEndSuggestions); // Show dropdown when there are suggestions or still loading
      });
    }
    error = null;
  }
  async function selectSuggestion(suggestion: Suggestion | string, type: "start" | "end") {
    const title = typeof suggestion === 'string' ? suggestion : suggestion.title;

    if (type === "start") {
      // Verify if the selected node is a valid starting node
      const isValidStartingNode = await verifyStartingNode(title);

      if (!isValidStartingNode) {
        // Clear the field and show error toast
        startEntry = "";
        startEntrySelected = false;
        displayErrorToast(`"${title}" is not a valid starting article in our database. Please select a different article.`);
        return;
      }

      startEntry = title;
      showStartSuggestions = false;
      startEntrySelected = true;
    } else {
      // type === 'end'
      const isValidEndingNode = await verifyEndingNode(title);

      if (!isValidEndingNode) {
        endEntry = "";
        endEntrySelected = false;
        displayErrorToast(`"${title}" is not a valid target article in our database. Please select a different article.`);
        return;
      }

      endEntry = title;
      showEndSuggestions = false;
      endEntrySelected = true;
    }
    error = null;
  }

  async function fetchPath() {
    error = null;

    if (!startEntrySelected || !endEntrySelected) {
      error =
        "Please select both a starting and ending entry from the dropdown suggestions.";
      return;
    }

    if (!startEntry.trim() || !endEntry.trim()) {
      error =
        "Starting and ending entries cannot be empty. Please select from suggestions.";
      return;
    }

    isLoading = true;
    path = [];

    // Store the resolved node names when we attempt to solve
    resolvedStartNode = startEntry;
    resolvedEndNode = endEntry;

    try {
      const res = await fetch(
        `/api/solve?start=${encodeURIComponent(startEntry)}&end=${encodeURIComponent(endEntry)}`
      )
        .then((response) => {
          if (!response.ok) {
            // If the server responds with an error status, try to parse the error message if it's JSON
            return response
              .json()
              .then((errData) => {
                throw new Error(
                  errData.message || "Failed to fetch path. Please try again."
                );
              })
              .catch(() => {
                // If parsing error JSON fails, or if it's not JSON, use a generic error
                throw new Error(
                  "Failed to fetch path. Please try again. Status: " +
                    response.status
                );
              });
          }
          return response.json(); // Expecting an array of arrays, e.g., [["Path1", "Step2"], ["Path2", "StepB"]]
        })
        .catch((error) => {
          console.error("Error fetching path:", error);
          // Ensure a user-friendly message is passed on
          throw new Error(
            error.message || "An error occurred while fetching the path."
          );
        });

        path = res.paths || [];
        pathingTime = res.time || -1;

      // If the API returns an empty array for no paths found, path will be [], and path.length will be 0.
      // If there was an actual error during fetch, it's caught below.
    } catch (e) {
      console.error("Error in fetchPath execution:", e);
      error = e instanceof Error ? e.message : "An unexpected error occurred. Please try again.";
      path = []; // Ensure path is empty on error
    } finally {
      isLoading = false;
    }
  }

  // Handle clicks outside suggestions to close dropdowns
  function handleClickOutside(event: MouseEvent) {
    if (!event.target || !(event.target as Element).closest(".autocomplete-container")) {
      showStartSuggestions = false;
      showEndSuggestions = false;
    }
  }
</script>

<svelte:window on:click={handleClickOutside} />

<div class="max-w-5xl mx-auto p-6">
   <!-- Hero Section -->
   <div class="text-center mb-12">
     <h1 class="text-4xl md:text-5xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent mb-4">
       Wikipedia Race Solver
     </h1>
     <p class="text-lg text-gray-600 dark:text-gray-300 max-w-2xl mx-auto">
       Find the shortest path between two Wikipedia articles using our intelligent search algorithm
     </p>
   </div>
  <!-- Input Form Section -->
  <div class="bg-white dark:bg-gray-800 rounded-2xl shadow-xl p-8 mb-8 border border-gray-200 dark:border-gray-700">
    <div class="grid md:grid-cols-2 gap-8">
      <!-- Start Entry -->
      <div class="relative">
        <div class="flex flex-col">
          <label for="start-entry" class="mb-3 text-sm font-semibold text-gray-700 dark:text-gray-300 uppercase tracking-wide">
            Start Article
          </label>
          <div class="relative">
            <input
              id="start-entry"
              type="text"
              autocomplete="off"
              bind:value={startEntry}
              on:input={(e) => handleInput(e, "start")}
              on:focus={() =>
                (showStartSuggestions =
                  startEntry.length >= 1 && startSuggestions.length > 0)}
              placeholder="Enter starting Wikipedia article..."
              class="w-full px-4 py-3 pl-12 border-2 border-gray-200 dark:border-gray-600 rounded-xl focus:ring-4 focus:ring-blue-500/20 focus:border-blue-500 bg-white dark:bg-gray-800 text-gray-900 dark:text-white transition-all duration-200 text-lg"
            />
            <div class="absolute left-4 top-1/2 transform -translate-y-1/2 text-gray-400">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path>
              </svg>
            </div>
      {#if startEntrySelected}
              <button
                type="button"
                class="absolute right-12 top-1/2 transform -translate-y-1/2 p-3 text-gray-400 hover:text-blue-500 transition-colors duration-200"
                on:click={() => window.open(`https://en.wikipedia.org/wiki/${startEntry.replace(/\s+/g, '_')}`, '_blank')}
                title="Open in new tab"
        aria-label="Open start article in new tab"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"></path>
                </svg>
              </button>
            {/if}
            <button
              type="button"
              class="absolute right-3 top-1/2 transform -translate-y-1/2 px-3 py-1 bg-gradient-to-r from-green-500 to-emerald-500 hover:from-green-600 hover:to-emerald-600 text-white rounded-lg transition-all duration-200 flex items-center justify-center min-w-[36px] h-8 text-sm font-medium shadow-lg disabled:opacity-70 disabled:cursor-not-allowed"
              on:click={randomizeStart}
              title="Randomize start entry"
              disabled={isRandomizingStart}
              aria-busy={isRandomizingStart}
            >
              {#if isRandomizingStart}
                <svg class="animate-spin h-4 w-4 text-white" viewBox="0 0 24 24">
                  <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                  <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"></path>
                </svg>
              {:else}
                🎲
              {/if}
            </button>
          </div>
        </div>
      {#if showStartSuggestions}
        <ul class="absolute top-full left-0 right-0 bg-white dark:bg-gray-800 border-2 border-blue-200 dark:border-blue-800 max-h-60 overflow-y-auto z-10 list-none p-0 m-0 rounded-b-xl shadow-2xl start-scrollbar">
          {#if isLoadingStartSuggestions}
            <li class="px-4 py-3 text-gray-500 dark:text-gray-400 italic text-center cursor-default flex items-center justify-center">
              <div class="animate-spin rounded-full h-5 w-5 border-b-2 border-blue-500 mr-2"></div>
              Loading suggestions...
            </li>
          {:else if startSuggestions.length > 0}
            {#each startSuggestions as suggestion (suggestion)}
              <li class="px-0 py-0 border-b border-gray-100 dark:border-gray-700 last:border-b-0">
                <button type="button" class="w-full text-left px-4 py-3 hover:bg-gradient-to-r hover:from-blue-50 hover:to-indigo-50 dark:hover:from-gray-700 dark:hover:to-gray-600 transition-all duration-200" on:click={() => selectSuggestion(suggestion, "start")} aria-label={`Select ${suggestion.title} as start`}>
                  <div class="font-medium text-gray-900 dark:text-white">{suggestion.title || suggestion}</div>
                  {#if suggestion.description}
                    <div class="text-sm text-gray-500 dark:text-gray-400 mt-1">{suggestion.description}</div>
                  {:else}
                    <div class="text-sm text-gray-400 dark:text-gray-500 mt-1 italic">No description available.</div>
                  {/if}
                </button>
              </li>
            {/each}
          {:else}
            <li class="px-4 py-3 text-gray-500 dark:text-gray-400 italic text-center cursor-default">No results found</li>
          {/if}
        </ul>
      {/if}
    </div>

      <!-- End Entry -->
      <div class="relative">
        <div class="flex flex-col">
          <label for="end-entry" class="mb-3 text-sm font-semibold text-gray-700 dark:text-gray-300 uppercase tracking-wide">
            Target Article
          </label>
          <div class="relative">
            <input
              id="end-entry"
              type="text"
              autocomplete="off"
              bind:value={endEntry}
              on:input={(e) => handleInput(e, "end")}
              on:focus={() =>
                (showEndSuggestions =
                  endEntry.length >= 1 && endSuggestions.length > 0)}
              placeholder="Enter target Wikipedia article..."
              class="w-full px-4 py-3 pl-12 border-2 border-gray-200 dark:border-gray-600 rounded-xl focus:ring-4 focus:ring-blue-500/20 focus:border-blue-500 bg-white dark:bg-gray-800 text-gray-900 dark:text-white transition-all duration-200 text-lg"
            />
            <div class="absolute left-4 top-1/2 transform -translate-y-1/2 text-gray-400">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"></path>
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"></path>
              </svg>
            </div>
      {#if endEntrySelected}
              <button
                type="button"
                class="absolute right-12 top-1/2 transform -translate-y-1/2 p-3 text-gray-400 hover:text-blue-500 transition-colors duration-200"
                on:click={() => window.open(`https://en.wikipedia.org/wiki/${endEntry.replace(/\s+/g, '_')}`, '_blank')}
                title="Open in new tab"
        aria-label="Open target article in new tab"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"></path>
                </svg>
              </button>
            {/if}
            <button
              type="button"
              class="absolute right-3 top-1/2 transform -translate-y-1/2 px-3 py-1 bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white rounded-lg transition-all duration-200 flex items-center justify-center min-w-[36px] h-8 text-sm font-medium shadow-lg disabled:opacity-70 disabled:cursor-not-allowed"
              on:click={randomizeEnd}
              title="Randomize end entry"
              disabled={isRandomizingEnd}
              aria-busy={isRandomizingEnd}
            >
              {#if isRandomizingEnd}
                <svg class="animate-spin h-4 w-4 text-white" viewBox="0 0 24 24">
                  <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                  <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"></path>
                </svg>
              {:else}
                🎲
              {/if}
            </button>
          </div>
        </div>
      {#if showEndSuggestions}
        <ul class="absolute top-full left-0 right-0 bg-white dark:bg-gray-800 border-2 border-purple-200 dark:border-purple-800 max-h-60 overflow-y-auto z-10 list-none p-0 m-0 rounded-b-xl shadow-2xl end-scrollbar">
          {#if isLoadingEndSuggestions}
            <li class="px-4 py-3 text-gray-500 dark:text-gray-400 italic text-center cursor-default flex items-center justify-center">
              <div class="animate-spin rounded-full h-5 w-5 border-b-2 border-purple-500 mr-2"></div>
              Loading suggestions...
            </li>
          {:else if endSuggestions.length > 0}
            {#each endSuggestions as suggestion (suggestion)}
              <li class="px-0 py-0 border-b border-gray-100 dark:border-gray-700 last:border-b-0">
                <button type="button" class="w-full text-left px-4 py-3 hover:bg-gradient-to-r hover:from-purple-50 hover:to-pink-50 dark:hover:from-gray-700 dark:hover:to-gray-600 transition-all duration-200" on:click={() => selectSuggestion(suggestion, "end")} aria-label={`Select ${suggestion.title} as target`}>
                  <div class="font-medium text-gray-900 dark:text-white">{suggestion.title || suggestion}</div>
                  {#if suggestion.description}
                    <div class="text-sm text-gray-500 dark:text-gray-400 mt-1">{suggestion.description}</div>
                  {:else}
                    <div class="text-sm text-gray-400 dark:text-gray-500 mt-1 italic">no desc</div>
                  {/if}
                </button>
              </li>
            {/each}
          {:else}
            <li class="px-4 py-3 text-gray-500 dark:text-gray-400 italic text-center cursor-default">No results found</li>
          {/if}
        </ul>
      {/if}
      </div>
    </div>

    <!-- Solve Button -->
    <div class="flex justify-center mt-8">
      <button on:click={fetchPath} disabled={isLoading} class="group relative px-8 py-4 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 disabled:from-gray-400 disabled:to-gray-500 text-white font-bold rounded-2xl transition-all duration-300 transform hover:scale-105 disabled:hover:scale-100 shadow-xl disabled:shadow-lg overflow-hidden">
        {#if isLoading}
          <div class="flex items-center">
            <div class="animate-spin rounded-full h-5 w-5 border-b-2 border-white mr-3"></div>
            Finding Path...
          </div>
        {:else}
          <div class="flex items-center">
            <svg class="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z"></path>
            </svg>
            Solve Race
          </div>
        {/if}
        <div class="absolute inset-0 bg-gradient-to-r from-white/0 via-white/20 to-white/0 transform -skew-x-12 -translate-x-full group-hover:translate-x-full transition-transform duration-1000"></div>
      </button>
    </div>
  </div>

  {#if error}
    <div class="mt-6 p-4 bg-red-50 dark:bg-red-900/20 border-2 border-red-200 dark:border-red-800 rounded-xl">
      <div class="flex items-center">
        <div class="flex-shrink-0">
          <svg class="w-5 h-5 text-red-600 dark:text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path>
          </svg>
        </div>
        <div class="ml-3">
          <p class="text-red-800 dark:text-red-300 font-medium">{error}</p>
        </div>
      </div>
    </div>
  {/if}
  {#if !error && path && path.length === 0 && !isLoading}
    <div class="mt-6 p-4 bg-amber-50 dark:bg-amber-900/20 border-2 border-amber-200 dark:border-amber-800 rounded-xl">
      <div class="flex items-center">
        <div class="flex-shrink-0">
          <svg class="w-5 h-5 text-amber-600 dark:text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"></path>
          </svg>
        </div>
        <div class="ml-3">
          <p class="text-amber-800 dark:text-amber-300 font-medium">
            No path found between <span class="font-bold">"{resolvedStartNode}"</span> and <span class="font-bold">"{resolvedEndNode}"</span>
          </p>
          <p class="text-amber-700 dark:text-amber-400 text-sm mt-1">Try different articles or check your spelling</p>
        </div>
      </div>
    </div>
  {/if}
  {#if path && path.length > 0}
    <div class="mt-12">
      <!-- Success Header -->
      <div class="text-center mb-8">
        <div class="inline-flex items-center px-4 py-2 bg-green-100 dark:bg-green-900/30 rounded-full mb-4">
          <svg class="w-5 h-5 text-green-600 dark:text-green-400 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path>
          </svg>
          <span class="text-green-800 dark:text-green-300 font-medium">Path Found!</span>
        </div>
        <h2 class="text-3xl font-bold bg-gradient-to-r from-green-600 to-emerald-600 bg-clip-text text-transparent mb-2">
          {path.length} Path{path.length > 1 ? "s" : ""} Discovered
        </h2>
        {#if pathingTime > 0}
          <p class="text-gray-600 dark:text-gray-400">Solved in <span class="font-semibold text-blue-600 dark:text-blue-400">{pathingTime}ms</span></p>
        {/if}
      </div>

      <!-- Path Results -->
      <div class="space-y-6">
        {#each path as individualPath, pathIndex (pathIndex)}
          <div class="group bg-white dark:bg-gray-800 rounded-2xl shadow-lg hover:shadow-xl transition-all duration-300 border border-gray-200 dark:border-gray-700 overflow-hidden">
            <!-- Path Header -->
            <div class="bg-gradient-to-r from-blue-500 to-indigo-600 px-6 py-4">
              <div class="flex items-center justify-between">
                <h3 class="text-lg font-bold text-white">Path Option {pathIndex + 1}</h3>
                <div class="flex items-center text-blue-100">
                  <span class="text-sm font-medium">{individualPath.length - 1} step{individualPath.length - 1 !== 1 ? "s" : ""}</span>
                </div>
              </div>
            </div>

            <!-- Path Content -->
            <div class="p-6">
              <!-- Render nodes and arrows in a single horizontal flex row so arrows sit between nodes -->
              <div class="flex flex-wrap items-center justify-center gap-4">
                {#each individualPath as entry, i (entry.title + i)}
                  <!-- Node -->
                  <div class="relative group/node">
                    <div class="bg-gradient-to-br from-blue-500 to-indigo-600 text-white px-4 py-3 rounded-xl text-sm font-semibold shadow-lg transform transition-all duration-200 group-hover/node:scale-105 min-w-[120px] text-center">
                      <a href={"https://wikipedia.com/wiki/" + entry.url} target="_blank" class="text-white hover:text-blue-100 transition-colors duration-200 block">
                        {entry.title}
                      </a>
                    </div>
                    {#if i === 0}
                      <div class="absolute -top-2 -left-2 w-6 h-6 bg-green-500 rounded-full flex items-center justify-center shadow-lg">
                        <svg class="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path>
                        </svg>
                      </div>
                    {:else if i === individualPath.length - 1}
                      <div class="absolute -top-2 -right-2 w-6 h-6 bg-red-500 rounded-full flex items-center justify-center shadow-lg">
                        <svg class="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"></path>
                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"></path>
                        </svg>
                      </div>
                    {/if}
                  </div>

                  <!-- Arrow -->
                  {#if i < individualPath.length - 1}
                    <div class="flex items-center justify-center">
                      <div class="flex items-center justify-center w-12 h-12 bg-gradient-to-r from-gray-100 to-gray-200 dark:from-gray-700 dark:to-gray-600 rounded-full shadow-md">
                        <svg class="w-6 h-6 text-gray-600 dark:text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 8l4 4m0 0l-4 4m4-4H3"></path>
                        </svg>
                      </div>
                    </div>
                  {/if}
                {/each}
              </div>
            </div>
          </div>
        {/each}
      </div>
    </div>
  {/if}

  <!-- Error Toast -->
  {#if showErrorToast}
    <div class="fixed top-4 right-4 z-50 max-w-sm">
      <div class="bg-red-50 dark:bg-red-900/20 border-2 border-red-200 dark:border-red-800 rounded-xl p-4 shadow-lg">
        <div class="flex items-start">
          <div class="flex-shrink-0">
            <svg class="w-5 h-5 text-red-600 dark:text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path>
            </svg>
          </div>
          <div class="ml-3 flex-1">
            <p class="text-red-800 dark:text-red-300 font-medium text-sm">{errorToastMessage}</p>
          </div>
          <button
            on:click={() => showErrorToast = false}
            class="ml-3 flex-shrink-0 text-red-600 dark:text-red-400 hover:text-red-800 dark:hover:text-red-200"
            aria-label="Close error notification"
          >
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path>
            </svg>
          </button>
        </div>
      </div>
    </div>
  {/if}

  <!-- Footer -->
  <footer class="mt-16 pt-8 border-t border-gray-200 dark:border-gray-700">
    <div class="text-center text-gray-600 dark:text-gray-400">
      <p class="text-sm">Built with SvelteKit & Tailwind CSS</p>
      <p class="text-xs mt-1">Find the shortest path between any two Wikipedia articles (probably)</p>
    </div>
  </footer>
</div>

<style>
  /* Custom scrollbars for suggestion dropdowns */
  :global(.start-scrollbar) {
    /* Firefox */
    scrollbar-width: thin;
    scrollbar-color: #60a5fa #eff6ff; /* thumb track */
  }
  :global(.start-scrollbar::-webkit-scrollbar) {
    width: 10px;
  }
  :global(.start-scrollbar::-webkit-scrollbar-track) {
    background: #eff6ff; /* blue-50 */
    border-radius: 0 0 0.75rem 0.75rem; /* match rounded-b-xl */
  }
  :global(.start-scrollbar::-webkit-scrollbar-thumb) {
    background: linear-gradient(180deg, #60a5fa, #3b82f6); /* blue-400 -> blue-500 */
    border-radius: 9999px;
    border: 2px solid #eff6ff;
  }
  :global(.start-scrollbar::-webkit-scrollbar-thumb:hover) {
    background: linear-gradient(180deg, #3b82f6, #2563eb); /* blue-500 -> blue-600 */
  }

  :global(.end-scrollbar) {
    /* Firefox */
    scrollbar-width: thin;
    scrollbar-color: #c084fc #faf5ff; /* thumb track */
  }
  :global(.end-scrollbar::-webkit-scrollbar) {
    width: 10px;
  }
  :global(.end-scrollbar::-webkit-scrollbar-track) {
    background: #faf5ff; /* purple-50 */
    border-radius: 0 0 0.75rem 0.75rem;
  }
  :global(.end-scrollbar::-webkit-scrollbar-thumb) {
    background: linear-gradient(180deg, #c084fc, #a855f7); /* purple-400 -> purple-500 */
    border-radius: 9999px;
    border: 2px solid #faf5ff;
  }
  :global(.end-scrollbar::-webkit-scrollbar-thumb:hover) {
    background: linear-gradient(180deg, #a855f7, #9333ea); /* purple-500 -> purple-600 */
  }

  /* Dark mode adjustments */
  :global(.dark .start-scrollbar) {
    scrollbar-color: #60a5fa #0b1220; /* blue thumb on dark track */
  }
  :global(.dark .start-scrollbar::-webkit-scrollbar-track) {
    background: #0b1220; /* deep slate */
  }
  :global(.dark .start-scrollbar::-webkit-scrollbar-thumb) {
    border-color: #0b1220;
  }

  :global(.dark .end-scrollbar) {
    scrollbar-color: #c084fc #111827; /* purple thumb on dark track */
  }
  :global(.dark .end-scrollbar::-webkit-scrollbar-track) {
    background: #111827; /* gray-900 */
  }
  :global(.dark .end-scrollbar::-webkit-scrollbar-thumb) {
    border-color: #111827;
  }
</style>

