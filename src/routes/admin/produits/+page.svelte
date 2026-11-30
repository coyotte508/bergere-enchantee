<script lang="ts">
	import Picture from '$lib/components/Picture.svelte';
	import {
		PRODUCT_KINDS,
		PRODUCT_KIND_LABELS,
		getProductKindLabel,
		type Product,
		type ProductKind,
	} from '$lib/types/Product';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	type StatusFilter = 'all' | 'active' | 'draft' | 'soldout';
	let statusFilter = $state<StatusFilter>('all');
	let kindFilter = $state<'all' | ProductKind>('all');
	let search = $state('');

	function matchesFilters(product: Product) {
		if (kindFilter !== 'all' && product.kind !== kindFilter) return false;
		const term = search.trim().toLowerCase();
		if (term && !product.name.toLowerCase().includes(term)) return false;
		return true;
	}

	const filteredActive = $derived(
		statusFilter === 'all' || statusFilter === 'active'
			? data.activeProducts.filter(matchesFilters)
			: []
	);
	const filteredDraft = $derived(
		statusFilter === 'all' || statusFilter === 'draft'
			? data.draftProducts.filter(matchesFilters)
			: []
	);
	const filteredSoldOut = $derived(
		statusFilter === 'all' || statusFilter === 'soldout'
			? data.soldOutProducts.filter(matchesFilters)
			: []
	);
	const totalFiltered = $derived(
		filteredActive.length + filteredDraft.length + filteredSoldOut.length
	);

	const statusTabs = $derived([
		{ id: 'all' as const, label: 'Tous', count: data.products.length },
		{ id: 'active' as const, label: 'En vente', count: data.activeProducts.length },
		{ id: 'draft' as const, label: 'Brouillons', count: data.draftProducts.length },
		{ id: 'soldout' as const, label: 'Épuisés', count: data.soldOutProducts.length },
	]);
</script>

{#snippet productCard(product: Product, variant: 'active' | 'draft' | 'soldout')}
	{@const photoCount = product.photos?.length ?? 0}
	<a
		href="/admin/produits/{product._id}"
		class="group flex flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm transition hover:border-sunray hover:shadow"
	>
		<div class="relative aspect-square w-full overflow-hidden bg-gray-100">
			{#if product.photos?.[0]}
				<Picture
					picture={product.photos[0]}
					fill
					sizes="(max-width: 640px) 45vw, (max-width: 1024px) 25vw, 240px"
					class="h-full w-full object-cover transition group-hover:scale-105 {variant === 'draft'
						? 'opacity-80'
						: variant === 'soldout'
							? 'grayscale'
							: ''}"
				/>
			{:else}
				<div class="flex h-full w-full flex-col items-center justify-center p-4 text-center">
					<span class="text-sm font-semibold text-red-600">Aucune photo</span>
					<span class="mt-1 text-xs text-gray-400">Cliquez pour en ajouter</span>
				</div>
			{/if}

			{#if variant === 'active'}
				<span
					class="absolute right-2 top-2 rounded-full px-2.5 py-0.5 text-xs font-bold text-white shadow-sm {product.stock >
					1
						? 'bg-sunray'
						: 'bg-green-600'}"
				>
					{product.stock > 1 ? `×${product.stock}` : 'En vente'}
				</span>
			{:else if variant === 'draft'}
				<span
					class="absolute right-2 top-2 rounded-full bg-yellow-500 px-2.5 py-0.5 text-xs font-bold text-white shadow-sm"
				>
					Brouillon
				</span>
			{:else}
				<span
					class="absolute right-2 top-2 rounded-full bg-red-600 px-2.5 py-0.5 text-xs font-bold text-white shadow-sm"
				>
					Épuisé
				</span>
			{/if}
		</div>

		<div class="flex flex-1 flex-col gap-1 p-3">
			<div class="truncate font-semibold text-oxford" title={product.name}>{product.name}</div>
			<div class="flex items-center justify-between text-sm">
				<span class="text-xs text-gray-500">{getProductKindLabel(product.kind)}</span>
				<span class="font-bold text-oxford">{product.price} €</span>
			</div>
			<div
				class="mt-auto pt-1 text-xs {photoCount === 0
					? 'font-semibold text-red-600'
					: 'text-gray-400'}"
			>
				{photoCount === 0 ? '⚠ Sans photo' : `${photoCount} photo${photoCount > 1 ? 's' : ''}`}
			</div>
		</div>
	</a>
{/snippet}

<div class="flex flex-col gap-6">
	<div class="flex flex-wrap items-start justify-between gap-4">
		<div>
			<h1 class="mb-1 text-2xl font-bold text-sunray">Produits de la page Ventes</h1>
			<p class="text-gray-500">
				Les articles publiés ici apparaissent sur la page
				<a href="/e-shop" target="_blank" rel="noopener" class="link">Ventes (/e-shop) ↗</a>.
			</p>
		</div>
		<div class="flex flex-wrap items-center gap-2">
			<a
				href="/admin/pages?pageId=%2Fe-shop"
				class="rounded-3xl border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-oxford transition hover:border-sunray hover:text-sunray"
			>
				Modifier la bannière Ventes
			</a>
			<a href="/admin/produits/nouveau" class="btn-sunray">+ Nouveau produit</a>
		</div>
	</div>

	<!-- Filters -->
	<div class="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
		<div class="flex flex-wrap gap-2">
			{#each statusTabs as tab (tab.id)}
				{@const active = statusFilter === tab.id}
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
					onclick={() => (statusFilter = tab.id)}
				>
					{tab.label} <span class="ml-1 opacity-75">({tab.count})</span>
				</button>
			{/each}
		</div>

		<div class="flex flex-wrap gap-2 sm:flex-nowrap">
			<select class="form-input py-1.5 text-base sm:w-44" bind:value={kindFilter}>
				<option value="all">Tous les types</option>
				{#each PRODUCT_KINDS as kind (kind)}
					<option value={kind}>{PRODUCT_KIND_LABELS[kind]}</option>
				{/each}
			</select>
			<input
				type="search"
				placeholder="Rechercher un produit…"
				class="form-input py-1.5 text-base sm:w-64"
				bind:value={search}
			/>
		</div>
	</div>

	{#if data.products.length === 0}
		<div class="rounded-xl border-2 border-dashed border-gray-200 py-12 text-center">
			<p class="mb-4 text-lg text-gray-500">Aucun produit créé pour le moment.</p>
			<a href="/admin/produits/nouveau" class="btn-sunray">Créer le premier produit</a>
		</div>
	{:else if totalFiltered === 0}
		<div class="rounded-xl border-2 border-dashed border-gray-200 py-10 text-center text-gray-500">
			Aucun produit ne correspond à votre recherche.
		</div>
	{:else}
		{#if filteredActive.length > 0}
			<section class="flex flex-col gap-3">
				<h2 class="text-lg font-bold text-green-700">
					En vente ({filteredActive.length})
				</h2>
				<div class="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
					{#each filteredActive as product (product._id)}
						{@render productCard(product, 'active')}
					{/each}
				</div>
			</section>
		{/if}

		{#if filteredDraft.length > 0}
			<section class="flex flex-col gap-3">
				<h2 class="text-lg font-bold text-yellow-700">
					Brouillons ({filteredDraft.length})
				</h2>
				<div class="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
					{#each filteredDraft as product (product._id)}
						{@render productCard(product, 'draft')}
					{/each}
				</div>
			</section>
		{/if}

		{#if filteredSoldOut.length > 0}
			<section class="flex flex-col gap-3">
				<h2 class="text-lg font-bold text-red-700">
					Épuisés ({filteredSoldOut.length})
				</h2>
				<div class="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
					{#each filteredSoldOut as product (product._id)}
						{@render productCard(product, 'soldout')}
					{/each}
				</div>
			</section>
		{/if}
	{/if}
</div>
