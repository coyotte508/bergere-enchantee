<script lang="ts">
	import type { PageData } from './$types';
	import { getOrderStatusDisplay, getOrderStatusColor, type OrderStatus } from '$lib/types/Order';

	let { data }: { data: PageData } = $props();

	let statusFilter = $state<OrderStatus | 'all'>('all');
	let search = $state('');

	const summaryCards = $derived([
		{
			status: 'pending' as const,
			label: 'En attente',
			count: data.pendingOrders.length,
			card: 'bg-yellow-50 border-yellow-200 text-yellow-800',
			sub: 'text-yellow-700',
		},
		{
			status: 'confirmed' as const,
			label: 'Confirmées',
			count: data.confirmedOrders.length,
			card: 'bg-blue-50 border-blue-200 text-blue-800',
			sub: 'text-blue-700',
		},
		{
			status: 'processing' as const,
			label: 'En préparation',
			count: data.processingOrders.length,
			card: 'bg-purple-50 border-purple-200 text-purple-800',
			sub: 'text-purple-700',
		},
		{
			status: 'shipped' as const,
			label: 'Expédiées',
			count: data.shippedOrders.length,
			card: 'bg-indigo-50 border-indigo-200 text-indigo-800',
			sub: 'text-indigo-700',
		},
		{
			status: 'delivered' as const,
			label: 'Livrées',
			count: data.deliveredOrders.length,
			card: 'bg-green-50 border-green-200 text-green-800',
			sub: 'text-green-700',
		},
		{
			status: 'cancelled' as const,
			label: 'Annulées',
			count: data.cancelledOrders.length,
			card: 'bg-red-50 border-red-200 text-red-800',
			sub: 'text-red-700',
		},
	]);

	const filteredOrders = $derived.by(() => {
		const term = search.trim().toLowerCase();
		return data.orders.filter((order) => {
			if (statusFilter !== 'all' && order.status !== statusFilter) return false;
			if (!term) return true;
			const haystack = [
				`#${order.orderNumber}`,
				String(order.orderNumber),
				order.customer.firstName,
				order.customer.lastName,
				order.customer.email,
				order.customer.phone ?? '',
				...order.items.map((i) => i.productSnapshot.name),
			]
				.join(' ')
				.toLowerCase();
			return haystack.includes(term);
		});
	});

	function toggleStatus(status: OrderStatus) {
		statusFilter = statusFilter === status ? 'all' : status;
	}

	function formatDate(date: Date | string): string {
		const d = typeof date === 'string' ? new Date(date) : date;
		return d.toLocaleDateString('fr-FR', {
			year: 'numeric',
			month: 'short',
			day: 'numeric',
			hour: '2-digit',
			minute: '2-digit',
		});
	}

	function formatPrice(price: number): string {
		return price.toLocaleString('fr', {
			currency: 'EUR',
			style: 'currency',
		});
	}
</script>

<div class="flex flex-col gap-6">
	<div>
		<h1 class="mb-1 text-2xl font-bold text-sunray">Commandes</h1>
		<p class="text-gray-500">
			Cliquez sur un statut pour filtrer les commandes, ou recherchez un client / numéro.
		</p>
	</div>

	<div class="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
		{#each summaryCards as item (item.status)}
			{@const active = statusFilter === item.status}
			<button
				type="button"
				class="rounded-xl border p-4 text-center transition {item.card} {active
					? 'ring-2 ring-oxford ring-offset-1'
					: 'hover:opacity-90'}"
				onclick={() => toggleStatus(item.status)}
			>
				<div class="text-2xl font-bold">{item.count}</div>
				<div class="text-sm font-medium {item.sub}">{item.label}</div>
			</button>
		{/each}
	</div>

	<div class="flex flex-wrap items-center justify-between gap-3">
		<div class="flex items-center gap-2 text-sm text-gray-600">
			<span>
				{filteredOrders.length} commande{filteredOrders.length > 1 ? 's' : ''}
				{#if statusFilter !== 'all'}
					(filtre : <strong>{getOrderStatusDisplay(statusFilter)}</strong>)
				{/if}
			</span>
			{#if statusFilter !== 'all'}
				<button type="button" class="link text-xs" onclick={() => (statusFilter = 'all')}>
					Tout afficher
				</button>
			{/if}
		</div>

		<input
			type="search"
			placeholder="Rechercher par numéro, client, article…"
			class="form-input py-1.5 text-base sm:max-w-xs"
			bind:value={search}
		/>
	</div>

	{#if data.orders.length === 0}
		<div class="rounded-xl border-2 border-dashed border-gray-200 py-12 text-center">
			<p class="text-lg text-gray-500">Aucune commande pour le moment.</p>
		</div>
	{:else if filteredOrders.length === 0}
		<div class="rounded-xl border-2 border-dashed border-gray-200 py-10 text-center text-gray-500">
			Aucune commande ne correspond à ce filtre.
		</div>
	{:else}
		<div class="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
			<div class="overflow-x-auto">
				<table class="min-w-full divide-y divide-gray-200">
					<thead class="bg-gray-50">
						<tr>
							<th
								class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500"
							>
								Commande
							</th>
							<th
								class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500"
							>
								Client
							</th>
							<th
								class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500"
							>
								Articles
							</th>
							<th
								class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500"
							>
								Total
							</th>
							<th
								class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500"
							>
								Statut
							</th>
							<th
								class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500"
							>
								Date
							</th>
							<th
								class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500"
							>
								Actions
							</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-gray-200 bg-white">
						{#each filteredOrders as order (order._id)}
							<tr class="hover:bg-gray-50">
								<td class="whitespace-nowrap px-6 py-4">
									<div class="text-sm font-semibold text-oxford">#{order.orderNumber}</div>
									<div class="text-xs text-gray-400">{order._id}</div>
								</td>
								<td class="whitespace-nowrap px-6 py-4">
									<div class="text-sm font-medium text-gray-900">
										{order.customer.firstName}
										{order.customer.lastName}
									</div>
									<div class="text-sm text-gray-500">{order.customer.email}</div>
									{#if order.customer.phone}
										<div class="text-sm text-gray-500">{order.customer.phone}</div>
									{/if}
								</td>
								<td class="px-6 py-4">
									<div class="text-sm text-gray-900">
										{order.items.length} article{order.items.length > 1 ? 's' : ''}
									</div>
									<div class="text-xs text-gray-500">
										{order.items
											.map((item) => `${item.productSnapshot.name} (×${item.quantity})`)
											.join(', ')}
									</div>
								</td>
								<td class="whitespace-nowrap px-6 py-4">
									<div class="text-sm font-semibold text-gray-900">{formatPrice(order.total)}</div>
									<div class="text-xs text-gray-500">
										Sous-total : {formatPrice(order.subtotal)}
									</div>
									<div class="text-xs text-gray-500">
										Livraison : {formatPrice(order.totalShipping)}
									</div>
								</td>
								<td class="whitespace-nowrap px-6 py-4">
									<span
										class="inline-flex rounded-full px-2.5 py-1 text-xs font-semibold {getOrderStatusColor(
											order.status
										)}"
									>
										{getOrderStatusDisplay(order.status)}
									</span>
								</td>
								<td class="whitespace-nowrap px-6 py-4 text-sm text-gray-500">
									{formatDate(order.createdAt)}
								</td>
								<td class="whitespace-nowrap px-6 py-4 text-sm font-medium">
									<a href="/admin/commandes/{order._id}" class="link font-semibold">
										Voir détails →
									</a>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</div>
	{/if}
</div>
