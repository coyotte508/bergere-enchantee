<script lang="ts">
	import Picture from '$lib/components/Picture.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	type Filter = 'all' | 'site' | 'product' | 'unused';
	let filter = $state<Filter>('all');
	let search = $state('');

	const counts = $derived.by(() => {
		let site = 0;
		let product = 0;
		let unused = 0;
		for (const photo of data.photos) {
			if (photo.productId) {
				product++;
			} else {
				site++;
				if (!(data.pageUsages[photo._id]?.length > 0)) {
					unused++;
				}
			}
		}
		return { all: data.photos.length, site, product, unused };
	});

	const filteredPhotos = $derived.by(() => {
		const term = search.trim().toLowerCase();
		return data.photos.filter((photo) => {
			if (filter === 'site' && photo.productId) return false;
			if (filter === 'product' && !photo.productId) return false;
			if (filter === 'unused' && (photo.productId || data.pageUsages[photo._id]?.length > 0)) {
				return false;
			}
			if (!term) return true;
			if (photo.name.toLowerCase().includes(term)) return true;
			if (photo.productId) {
				const prodName = data.productsById[photo.productId]?.name ?? photo.productId;
				if (prodName.toLowerCase().includes(term)) return true;
			}
			const usages = data.pageUsages[photo._id] ?? [];
			return usages.some((u) => u.pageName.toLowerCase().includes(term));
		});
	});

	function uniquePages(photoId: string) {
		const usages = data.pageUsages[photoId] ?? [];
		return usages.filter((u, idx) => usages.findIndex((o) => o.pageId === u.pageId) === idx);
	}

	const filterTabs: { id: Filter; label: string }[] = [
		{ id: 'all', label: 'Toutes' },
		{ id: 'site', label: 'Photos du site' },
		{ id: 'product', label: 'Photos produits' },
		{ id: 'unused', label: 'Non utilisées' },
	];
</script>

<div class="flex flex-col gap-6">
	<div class="flex flex-wrap items-start justify-between gap-4">
		<div>
			<h1 class="mb-1 text-2xl font-bold text-sunray">Photothèque</h1>
			<p class="text-gray-500">
				Retrouvez toutes vos photos (pages du site et produits). Cliquez sur une photo pour la
				renommer, la remplacer ou l’associer à un produit.
			</p>
		</div>
		<a href="/admin/photos/nouveau" class="btn-sunray shrink-0">+ Ajouter une photo</a>
	</div>

	<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
		<div class="flex flex-wrap gap-2">
			{#each filterTabs as tab (tab.id)}
				{@const active = filter === tab.id}
				<button
					type="button"
					class="rounded-xl border px-3 py-1.5 text-sm font-semibold transition"
					class:border-oxford={active}
					class:bg-oxford={active}
					class:text-white={active}
					class:border-gray-200={!active}
					class:bg-white={!active}
					class:text-gray-700={!active}
					class:hover:border-sunray={!active}
					onclick={() => (filter = tab.id)}
				>
					{tab.label}
					<span class="ml-1 opacity-75">({counts[tab.id]})</span>
				</button>
			{/each}
		</div>

		<input
			type="search"
			placeholder="Rechercher par nom, produit ou page…"
			class="form-input py-1.5 text-base sm:max-w-xs"
			bind:value={search}
		/>
	</div>

	{#if filteredPhotos.length === 0}
		<div class="rounded-xl border-2 border-dashed border-gray-200 p-10 text-center text-gray-500">
			{#if data.photos.length === 0}
				<p class="mb-4">Aucune photo dans la photothèque.</p>
				<a href="/admin/photos/nouveau" class="btn-sunray">Ajouter la première photo</a>
			{:else}
				<p>Aucune photo ne correspond à ce filtre.</p>
			{/if}
		</div>
	{:else}
		<div class="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
			{#each filteredPhotos as photo (photo._id)}
				{@const linkedProduct = photo.productId ? data.productsById[photo.productId] : null}
				{@const pages = uniquePages(photo._id)}
				<a
					href="/admin/photos/{photo._id}"
					class="group flex flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm transition hover:border-sunray hover:shadow"
				>
					<div
						class="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-gray-100 p-2"
					>
						<Picture
							picture={photo}
							fill
							sizes="(max-width: 640px) 45vw, (max-width: 1024px) 25vw, 240px"
							class="h-full w-full object-contain transition group-hover:scale-[1.02]"
						/>
					</div>
					<div class="flex flex-1 flex-col gap-1.5 p-3">
						<div class="truncate text-sm font-semibold text-oxford" title={photo.name}>
							{photo.name}
						</div>
						<div class="text-xs text-gray-400">
							{photo.storage.original.width} × {photo.storage.original.height} px
						</div>
						<div class="mt-auto flex flex-wrap gap-1 pt-1">
							{#if photo.productId}
								<span
									class="max-w-full truncate rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-semibold text-blue-800"
									title="Produit : {linkedProduct?.name ?? photo.productId}"
								>
									Produit : {linkedProduct?.name ?? photo.productId}
								</span>
							{:else if pages.length > 0}
								{#each pages as usage (usage.pageId)}
									<span
										class="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900"
									>
										{usage.pageName}
									</span>
								{/each}
							{:else}
								<span class="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] text-gray-500">
									Non utilisée
								</span>
							{/if}
						</div>
					</div>
				</a>
			{/each}
		</div>
	{/if}
</div>
