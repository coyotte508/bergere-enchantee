<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import { ACCEPTED_IMAGE_INPUT, readPhotoUpload } from '$lib/utils/photoUpload';
	import { uploadPendingImage } from '$lib/utils/clientPhotoUpload';
	import { PRODUCT_KINDS, PRODUCT_KIND_LABELS } from '$lib/types/Product';
	import type { ActionData } from './$types';

	let { form }: { form: ActionData } = $props();

	let formInput = $state<HTMLFormElement | null>(null);
	let photoIdInput = $state<HTMLInputElement | null>(null);
	let previewUrl = $state<string | null>(null);

	let loading = $state(false);
	let errorMessage = $state('');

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
	<div>
		<a href="/admin/produits" class="link text-sm">← Retour aux produits</a>
	</div>

	<div>
		<h1 class="mb-1 text-2xl font-bold text-sunray">Ajouter un produit</h1>
		<p class="text-gray-500">
			Le produit est créé en brouillon par défaut. Vous pourrez ensuite ajouter d’autres photos et
			le publier sur la page Ventes.
		</p>
	</div>

	<form
		method="post"
		class="flex max-w-2xl flex-col gap-5 rounded-xl border border-gray-200 bg-white p-6 shadow-sm"
		bind:this={formInput}
		onsubmit={submit}
	>
		<label class="flex flex-col gap-1">
			<span class="form-label text-base">Nom du produit</span>
			<input
				class="form-input py-1.5 text-base"
				type="text"
				name="name"
				maxlength="255"
				placeholder="Ex. Coussin velours fleuri"
				required
			/>
		</label>

		<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
			<label class="flex flex-col gap-1">
				<span class="form-label text-base">Prix (€)</span>
				<input
					class="form-input py-1.5 text-base"
					type="number"
					name="price"
					min="1"
					step="1"
					placeholder="Ex. 45"
					required
				/>
			</label>

			<label class="flex flex-col gap-1">
				<span class="form-label text-base">Type</span>
				<select name="kind" class="form-input py-1.5 text-base">
					{#each PRODUCT_KINDS as kind (kind)}
						<option value={kind}>{PRODUCT_KIND_LABELS[kind]}</option>
					{/each}
				</select>
			</label>
		</div>

		<label class="flex flex-col gap-1">
			<span class="form-label text-base">Description</span>
			<textarea name="description" rows="6" class="form-input py-2 text-base"></textarea>
		</label>

		<label class="flex flex-col gap-1">
			<span class="form-label text-base">Photo principale</span>
			<input
				type="file"
				accept={ACCEPTED_IMAGE_INPUT}
				class="form-input py-1.5 text-base"
				name="photo"
				onchange={onFileChange}
				required
			/>
			<span class="text-xs text-gray-400">
				Formats acceptés : JPEG, PNG, WebP, AVIF, GIF (20 Mo max).
			</span>
		</label>

		{#if previewUrl}
			<div
				class="flex max-h-72 items-center justify-center overflow-hidden rounded-xl bg-gray-100 p-3"
			>
				<img
					src={previewUrl}
					alt="Aperçu de la couverture"
					class="h-auto max-h-64 w-auto max-w-full rounded object-contain"
				/>
			</div>
		{/if}

		<input type="hidden" name="photoId" bind:this={photoIdInput} />

		<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
			<label class="flex flex-col gap-1">
				<span class="form-label text-base">Frais de livraison (€)</span>
				<input
					class="form-input py-1.5 text-base"
					type="number"
					name="shippingPrice"
					min="0"
					step="0.01"
					value="0"
					placeholder="0.00"
					required
				/>
			</label>
		</div>

		<label class="flex items-start gap-2 text-sm text-gray-700">
			<input type="checkbox" name="canGroupShipping" class="form-checkbox mt-0.5 rounded" />
			<span>
				Peut être groupé avec d’autres articles (seuls les frais de port les plus élevés seront
				facturés)
			</span>
		</label>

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
				{loading ? 'Création en cours…' : 'Créer le produit'}
			</button>
			<a href="/admin/produits" class="text-sm text-gray-500 hover:underline">Annuler</a>
		</div>
	</form>
</div>
