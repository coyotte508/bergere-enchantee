<script lang="ts">
	import { page } from '$app/state';
	import type { Snippet } from 'svelte';
	import type { LayoutData } from './$types';

	let { data, children }: { data: LayoutData; children: Snippet } = $props();

	const tabs = $derived([
		{ href: '/admin/pages', label: 'Pages', badge: null, alert: false },
		{
			href: '/admin/produits',
			label: 'Ventes / Produits',
			badge: data.adminCounts.products,
			alert: false,
		},
		{ href: '/admin/photos', label: 'Photos', badge: data.adminCounts.photos, alert: false },
		{
			href: '/admin/commandes',
			label: 'Commandes',
			badge: data.adminCounts.pendingOrders > 0 ? data.adminCounts.pendingOrders : null,
			alert: data.adminCounts.pendingOrders > 0,
		},
	]);
</script>

<header class="sticky top-0 z-20 border-b border-white/10 bg-oxford text-white shadow">
	<nav class="mx-auto flex max-w-screen-2xl flex-wrap items-center gap-1 px-4 sm:px-6">
		{#each tabs as tab (tab.href)}
			{@const active = page.url.pathname.startsWith(tab.href)}
			<a
				href={tab.href}
				class="flex items-center gap-2 border-b-2 px-3 py-3 text-sm font-semibold transition hover:text-sunray sm:px-4 sm:text-base"
				class:text-sunray={active}
				class:border-sunray={active}
				class:border-transparent={!active}
			>
				<span>{tab.label}</span>
				{#if tab.badge !== null}
					<span
						class="rounded-full px-2 py-0.5 text-xs font-bold leading-none {tab.alert
							? 'bg-sunray text-oxford'
							: 'bg-white/15 text-white/90'}"
					>
						{tab.badge}
					</span>
				{/if}
			</a>
		{/each}

		<a
			href="/"
			target="_blank"
			rel="noopener"
			class="ml-auto hidden py-3 text-sm text-white/75 transition hover:text-sunray sm:inline-flex"
		>
			Voir le site ↗
		</a>
	</nav>
</header>

<main class="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 px-4 py-8 sm:px-6">
	{@render children()}
</main>
