<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import PictureComponent from '$lib/components/Picture.svelte';
	import type { Picture as PictureDoc } from '$lib/types/Picture';
	import { ACCEPTED_IMAGE_INPUT } from '$lib/utils/photoUpload';
	import { readApiError, uploadPendingImage } from '$lib/utils/clientPhotoUpload';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	let photoOverride = $state<PictureDoc | null>(null);
	const photo = $derived(
		photoOverride && photoOverride._id === data.photo._id ? photoOverride : data.photo
	);

	let replacing = $state(false);
	let replaceError = $state('');
	let replaceSuccess = $state(false);

	const largestFormat = $derived(
		photo.storage.formats.reduce(
			(best, f) => (f.width > best.width ? f : best),
			photo.storage.formats[0]
		)
	);

	function formatBytes(bytes: number): string {
		if (bytes < 1024) return `${bytes} o`;
		if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
		return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
	}

	function formatDate(date: Date | string | undefined): string {
		if (!date) return '—';
		const d = typeof date === 'string' ? new Date(date) : date;
		return d.toLocaleDateString('fr-FR', {
			year: 'numeric',
			month: 'short',
			day: 'numeric',
			hour: '2-digit',
			minute: '2-digit',
		});
	}

	async function handleReplaceFile(file: File) {
		if (replacing) return;
		replacing = true;
		replaceError = '';
		replaceSuccess = false;

		try {
			const pendingId = await uploadPendingImage(file, photo.name);
			const res = await fetch(`/admin/photos/${encodeURIComponent(photo._id)}/replace`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ photoId: pendingId }),
			});
			if (!res.ok) {
				throw new Error(await readApiError(res, "Impossible de remplacer l'image."));
			}
			const updated = (await res.json()) as PictureDoc;
			photoOverride = updated;
			replaceSuccess = true;
			await invalidateAll();
		} catch (err) {
			replaceError = err instanceof Error ? err.message : "Erreur lors du remplacement de l'image.";
		} finally {
			replacing = false;
		}
	}

	function onReplaceChange(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (file) {
			handleReplaceFile(file);
		}
		input.value = '';
	}

	function onPaste(event: ClipboardEvent) {
		const target = event.target as HTMLElement | null;
		if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
			return;
		}
		for (const item of event.clipboardData?.items ?? []) {
			if (item.type.startsWith('image/')) {
				const file = item.getAsFile();
				if (file) {
					event.preventDefault();
					handleReplaceFile(file);
					return;
				}
			}
		}
	}

	function confirmDelete(event: SubmitEvent) {
		const warnings: string[] = [];
		if (data.linkedProduct) {
			warnings.push(`elle est associée au produit « ${data.linkedProduct.name} »`);
		}
		if (data.usages.length > 0) {
			const pageNames = data.usages
				.map((u) => u.pageName)
				.filter((name, i, arr) => arr.indexOf(name) === i)
				.join(', ');
			warnings.push(`elle est utilisée sur : ${pageNames}`);
		}
		const extra =
			warnings.length > 0
				? `\n\nAttention : ${warnings.join(' et ')}.\nSi vous souhaitez la changer sans casser les liens, utilisez plutôt « Remplacer l'image ».`
				: '';
		if (!confirm(`Supprimer définitivement la photo « ${photo.name} » ?${extra}`)) {
			event.preventDefault();
		}
	}
</script>

<svelte:window onpaste={onPaste} />

<div class="flex flex-col gap-6">
	<div class="flex flex-wrap items-center gap-3 text-sm">
		{#if data.linkedProduct}
			<a href="/admin/produits/{data.linkedProduct._id}" class="link font-semibold">
				← Retour au produit « {data.linkedProduct.name} »
			</a>
			<span class="text-gray-300">|</span>
		{/if}
		<a href="/admin/photos" class="link">← Retour à la photothèque</a>
	</div>

	<div class="flex flex-wrap items-center justify-between gap-2">
		<div>
			<h1 class="text-2xl font-bold text-sunray">{photo.name}</h1>
			<p class="text-xs text-gray-400">ID : {photo._id}</p>
		</div>
		{#if largestFormat}
			<a
				href="/photos/raw/{photo._id}/format/{largestFormat.width}?v={new Date(
					photo.updatedAt
				).getTime()}"
				target="_blank"
				rel="noopener"
				class="link text-sm"
			>
				Ouvrir l’image en grand ↗
			</a>
		{/if}
	</div>

	{#if form?.error}
		<p
			role="alert"
			class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
		>
			{form.error}
		</p>
	{/if}

	<div class="grid grid-cols-1 gap-6 lg:grid-cols-3">
		<!-- Image preview with faithful natural aspect ratio -->
		<div
			class="flex flex-col gap-4 rounded-xl border border-gray-200 bg-white p-5 shadow-sm lg:col-span-2"
		>
			<div
				class="flex min-h-[280px] w-full items-center justify-center overflow-hidden rounded-xl bg-gray-100 p-4"
			>
				<PictureComponent
					picture={photo}
					fill
					sizes="(max-width: 1024px) 95vw, 900px"
					class="h-auto max-h-[68vh] w-auto max-w-full rounded object-contain shadow-sm"
				/>
			</div>

			<dl class="grid grid-cols-2 gap-4 border-t border-gray-100 pt-4 text-sm sm:grid-cols-4">
				<div>
					<dt class="text-xs uppercase tracking-wide text-gray-400">Dimensions</dt>
					<dd class="font-semibold text-oxford">
						{photo.storage.original.width} × {photo.storage.original.height} px
					</dd>
				</div>
				<div>
					<dt class="text-xs uppercase tracking-wide text-gray-400">Taille originale</dt>
					<dd class="font-semibold text-oxford">{formatBytes(photo.storage.original.size)}</dd>
				</div>
				<div>
					<dt class="text-xs uppercase tracking-wide text-gray-400">Ajoutée le</dt>
					<dd class="text-gray-700">{formatDate(photo.createdAt)}</dd>
				</div>
				<div>
					<dt class="text-xs uppercase tracking-wide text-gray-400">Modifiée le</dt>
					<dd class="text-gray-700">{formatDate(photo.updatedAt)}</dd>
				</div>
			</dl>
		</div>

		<!-- Management sidebar -->
		<div class="flex flex-col gap-5">
			<!-- Rename -->
			<section class="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
				<h2 class="mb-3 text-lg font-bold text-oxford">Nom de la photo</h2>
				<form method="post" action="?/update" use:enhance class="flex flex-col gap-3">
					<input
						type="text"
						name="name"
						class="form-input py-1.5 text-base"
						value={photo.name}
						maxlength="255"
						required
					/>
					<div class="flex items-center gap-3">
						<button type="submit" class="btn text-sm">Enregistrer le nom</button>
						{#if form?.saved === 'name'}
							<span class="text-sm font-semibold text-green-600">✓ Enregistré</span>
						{/if}
					</div>
				</form>
			</section>

			<!-- Replace image in-place -->
			<section class="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
				<h2 class="mb-1 text-lg font-bold text-oxford">Remplacer l’image</h2>
				<p class="mb-3 text-xs text-gray-500">
					Remplace le fichier tout en conservant le produit associé, l’ordre et tous les liens sur
					les pages du site.
				</p>

				<label
					class="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-gray-300 px-4 py-4 text-center text-sm font-semibold text-gray-600 transition hover:border-sunray hover:text-sunray"
				>
					{#if replacing}
						<span>Remplacement en cours…</span>
					{:else}
						<span>Choisir une nouvelle image</span>
						<span class="text-xs font-normal text-gray-400">
							JPEG, PNG, WebP (ou collez avec Ctrl+V)
						</span>
					{/if}
					<input
						type="file"
						accept={ACCEPTED_IMAGE_INPUT}
						class="hidden"
						disabled={replacing}
						onchange={onReplaceChange}
					/>
				</label>

				{#if replaceSuccess}
					<p class="mt-2 text-sm font-semibold text-green-600">✓ Image remplacée avec succès.</p>
				{/if}
				{#if replaceError}
					<p role="alert" class="mt-2 text-sm text-red-700">{replaceError}</p>
				{/if}
			</section>

			<!-- Product link -->
			<section class="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
				<h2 class="mb-1 text-lg font-bold text-oxford">Produit associé</h2>
				<p class="mb-3 text-xs text-gray-500">
					Associez cette photo à un produit pour qu’elle apparaisse sur sa fiche dans Ventes, ou
					laissez « Aucun » pour l’utiliser sur les pages du site.
				</p>

				<form method="post" action="?/linkProduct" use:enhance class="flex flex-col gap-3">
					<select
						name="productId"
						class="form-input py-1.5 text-base"
						value={photo.productId ?? ''}
					>
						<option value="">Aucun produit (photo du site)</option>
						{#each data.products as product (product._id)}
							<option value={product._id}>
								{product.name}{product.state === 'draft' ? ' (brouillon)' : ''}
							</option>
						{/each}
					</select>
					<div class="flex flex-wrap items-center gap-3">
						<button type="submit" class="btn text-sm">Mettre à jour</button>
						{#if form?.saved === 'product'}
							<span class="text-sm font-semibold text-green-600">✓ Association mise à jour</span>
						{/if}
					</div>
				</form>

				{#if data.linkedProduct}
					<div class="mt-3 border-t border-gray-100 pt-3">
						<a href="/admin/produits/{data.linkedProduct._id}" class="link text-sm font-semibold">
							Ouvrir le produit « {data.linkedProduct.name} » →
						</a>
					</div>
				{/if}
			</section>

			<!-- Page usages -->
			<section class="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
				<h2 class="mb-2 text-lg font-bold text-oxford">Utilisation sur les pages</h2>
				{#if data.usages.length === 0}
					<p class="text-sm text-gray-500">
						{photo.productId
							? 'Affichée sur la fiche du produit associé.'
							: 'Cette photo n’est actuellement utilisée sur aucune page.'}
					</p>
				{:else}
					<ul class="flex flex-col gap-2 text-sm">
						{#each data.usages as usage (`${usage.pageId}:${usage.fieldKey}`)}
							<li class="flex items-center justify-between gap-2 rounded-lg bg-gray-50 px-3 py-2">
								<span class="font-medium text-oxford">{usage.pageName}</span>
								<a
									href="/admin/pages?pageId={encodeURIComponent(usage.pageId)}"
									class="link text-xs"
								>
									Modifier →
								</a>
							</li>
						{/each}
					</ul>
				{/if}
			</section>

			<!-- Delete -->
			<section class="rounded-xl border border-red-200 bg-red-50/40 p-5">
				<h2 class="mb-1 text-base font-bold text-red-700">Supprimer la photo</h2>
				<p class="mb-3 text-xs text-gray-600">
					Action définitive. Pour changer l’image sans perdre le lien avec le produit ou les pages,
					utilisez « Remplacer l’image » ci-dessus.
				</p>
				<form method="post" action="?/delete" onsubmit={confirmDelete} use:enhance>
					<button type="submit" class="btn-red text-sm">Supprimer définitivement</button>
				</form>
			</section>
		</div>
	</div>
</div>
