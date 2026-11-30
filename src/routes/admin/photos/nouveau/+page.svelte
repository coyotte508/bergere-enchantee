<script lang="ts">
	import { page } from '$app/state';
	import { onDestroy, tick } from 'svelte';
	import { ACCEPTED_IMAGE_INPUT, readPhotoUpload, suggestPhotoName } from '$lib/utils/photoUpload';
	import { uploadPendingImage } from '$lib/utils/clientPhotoUpload';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const urlProductId = $derived(
		page.url.searchParams.get('productId')?.trim() || data.initialProductId
	);
	let selectedProductId = $state(data.initialProductId);
	let photoName = $state('');
	let previewUrl = $state<string | null>(null);

	$effect(() => {
		if (urlProductId) {
			selectedProductId = urlProductId;
		}
	});

	let photoIdInput = $state<HTMLInputElement | null>(null);
	let formInput = $state<HTMLFormElement | null>(null);

	let errorMessage = $state('');
	let loading = $state(false);

	onDestroy(() => {
		if (previewUrl) URL.revokeObjectURL(previewUrl);
	});

	function onFileChange(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (previewUrl) {
			URL.revokeObjectURL(previewUrl);
			previewUrl = null;
		}
		if (file) {
			previewUrl = URL.createObjectURL(file);
			if (!photoName.trim()) {
				photoName = suggestPhotoName(file.name);
			}
		}
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();

		if (loading || !formInput) return;
		errorMessage = '';
		if (!formInput.reportValidity()) return;

		const upload = readPhotoUpload(new FormData(formInput));
		if (upload.error !== undefined) {
			errorMessage = upload.error;
			return;
		}
		const { name, file } = upload;

		loading = true;
		try {
			const photoId = await uploadPendingImage(file, name);

			if (photoIdInput) {
				photoIdInput.value = photoId;
			}

			await tick();

			formInput.submit();
		} catch (err) {
			errorMessage =
				err instanceof Error
					? err.message
					: 'L’envoi de la photo a échoué. Vérifiez votre connexion et réessayez.';
			loading = false;
		}
	}
</script>

<div class="flex flex-col gap-6">
	<div class="flex items-center gap-3 text-sm">
		{#if selectedProductId}
			<a href="/admin/produits/{selectedProductId}" class="link font-semibold">
				← Retour au produit
			</a>
			<span class="text-gray-300">|</span>
		{/if}
		<a href="/admin/photos" class="link">← Retour à la photothèque</a>
	</div>

	<div>
		<h1 class="mb-1 text-2xl font-bold text-sunray">Ajouter une photo</h1>
		<p class="text-gray-500">
			Importez une image (JPEG, PNG, WebP) dans la photothèque ou associez-la directement à un
			produit.
		</p>
	</div>

	<form
		method="post"
		class="flex max-w-2xl flex-col gap-5 rounded-xl border border-gray-200 bg-white p-6 shadow-sm"
		onsubmit={submit}
		bind:this={formInput}
	>
		<label class="flex flex-col gap-1">
			<span class="form-label text-base">Image</span>
			<input
				type="file"
				name="photo"
				accept={ACCEPTED_IMAGE_INPUT}
				class="form-input py-1.5 text-base"
				onchange={onFileChange}
				required
			/>
			<span class="text-xs text-gray-400"
				>Formats acceptés : JPEG, PNG, WebP, AVIF, GIF (20 Mo max).</span
			>
		</label>

		{#if previewUrl}
			<div
				class="flex max-h-72 items-center justify-center overflow-hidden rounded-xl bg-gray-100 p-3"
			>
				<img
					src={previewUrl}
					alt="Aperçu"
					class="h-auto max-h-64 w-auto max-w-full rounded object-contain"
				/>
			</div>
		{/if}

		<label class="flex flex-col gap-1">
			<span class="form-label text-base">Nom de la photo</span>
			<input
				class="form-input py-1.5 text-base"
				type="text"
				name="name"
				bind:value={photoName}
				placeholder="Ex. Fauteuil crapaud velours bleu"
				maxlength="255"
				required
			/>
		</label>

		<label class="flex flex-col gap-1">
			<span class="form-label text-base">Associer à un produit (optionnel)</span>
			<select name="productId" class="form-input py-1.5 text-base" bind:value={selectedProductId}>
				<option value="">Aucun produit (photo générale du site)</option>
				{#each data.products as product (product._id)}
					<option value={product._id}>
						{product.name}{product.state === 'draft' ? ' (brouillon)' : ''}
					</option>
				{/each}
			</select>
			<span class="text-xs text-gray-400">
				Si un produit est sélectionné, la photo s’affichera sur sa fiche dans la page Ventes.
			</span>
		</label>

		<input type="hidden" name="photoId" bind:this={photoIdInput} />

		{#if errorMessage || form?.error}
			<p
				role="alert"
				class="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
			>
				{errorMessage || form?.error}
			</p>
		{/if}

		<div class="flex items-center gap-3 pt-2">
			<button type="submit" class="btn" disabled={loading}>
				{loading ? 'Envoi en cours…' : 'Ajouter la photo'}
			</button>
			<a
				href={selectedProductId ? `/admin/produits/${selectedProductId}` : '/admin/photos'}
				class="text-sm text-gray-500 hover:underline"
			>
				Annuler
			</a>
		</div>
	</form>
</div>
