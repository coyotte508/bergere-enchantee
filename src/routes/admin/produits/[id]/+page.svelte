<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import PictureComponent from '$lib/components/Picture.svelte';
	import type { Picture as PictureDoc } from '$lib/types/Picture';
	import { PRODUCT_KINDS, PRODUCT_KIND_LABELS } from '$lib/types/Product';
	import { ACCEPTED_IMAGE_INPUT, suggestPhotoName } from '$lib/utils/photoUpload';
	import { readApiError, uploadPendingImage } from '$lib/utils/clientPhotoUpload';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	let photos = $state<PictureDoc[]>(data.product.photos);
	let availablePhotos = $state<PictureDoc[]>(data.availablePhotos);
	let lastProductId = $state(data.product._id);

	$effect(() => {
		if (data.product._id !== lastProductId) {
			lastProductId = data.product._id;
			photos = data.product.photos;
			availablePhotos = data.availablePhotos;
		}
	});

	let uploading = $state(false);
	let busyPhotoId = $state<string | null>(null);
	let photoError = $state('');
	let photoNotice = $state('');

	let libraryOpen = $state(false);
	let librarySearch = $state('');

	const filteredLibrary = $derived.by(() => {
		const term = librarySearch.trim().toLowerCase();
		return term
			? availablePhotos.filter((p) => p.name.toLowerCase().includes(term))
			: availablePhotos;
	});

	const statusBadge = $derived(
		data.product.state === 'draft'
			? { label: 'Brouillon (non visible sur Ventes)', classes: 'bg-yellow-100 text-yellow-800' }
			: data.product.stock === 0
				? { label: 'Épuisé (affiché en épuisé sur Ventes)', classes: 'bg-red-100 text-red-800' }
				: {
						label: `En vente (stock : ${data.product.stock})`,
						classes: 'bg-green-100 text-green-800',
					}
	);

	function clearPhotoMessages() {
		photoError = '';
		photoNotice = '';
	}

	async function uploadFiles(files: FileList | File[]) {
		const list = Array.from(files);
		if (list.length === 0 || uploading) return;
		clearPhotoMessages();
		uploading = true;

		let addedCount = 0;
		try {
			for (const file of list) {
				const photoName = suggestPhotoName(file.name, data.product.name);
				const pendingId = await uploadPendingImage(file, photoName);
				const res = await fetch(`/admin/produits/${encodeURIComponent(data.product._id)}/photos`, {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ photoId: pendingId }),
				});
				if (!res.ok) {
					throw new Error(await readApiError(res, "Impossible d'ajouter la photo au produit."));
				}
				const created = (await res.json()) as PictureDoc;
				photos = [...photos, created];
				addedCount++;
			}
			photoNotice =
				addedCount > 1 ? `${addedCount} photos ajoutées au produit.` : 'Photo ajoutée au produit.';
			await invalidateAll();
		} catch (err) {
			photoError =
				err instanceof Error ? err.message : "Erreur lors de l'ajout de la photo au produit.";
		} finally {
			uploading = false;
		}
	}

	function onAddFilesChange(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		if (input.files && input.files.length > 0) {
			uploadFiles(input.files);
		}
		input.value = '';
	}

	function onPaste(event: ClipboardEvent) {
		const target = event.target as HTMLElement | null;
		if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
			return;
		}
		const pasted: File[] = [];
		for (const item of event.clipboardData?.items ?? []) {
			if (item.type.startsWith('image/')) {
				const file = item.getAsFile();
				if (file) pasted.push(file);
			}
		}
		if (pasted.length > 0) {
			event.preventDefault();
			uploadFiles(pasted);
		}
	}

	async function replacePhoto(photo: PictureDoc, file: File) {
		if (busyPhotoId) return;
		clearPhotoMessages();
		busyPhotoId = photo._id;
		try {
			const pendingId = await uploadPendingImage(file, photo.name);
			const res = await fetch(`/admin/photos/${encodeURIComponent(photo._id)}/replace`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ photoId: pendingId }),
			});
			if (!res.ok) {
				throw new Error(await readApiError(res, 'Impossible de remplacer la photo.'));
			}
			const updated = (await res.json()) as PictureDoc;
			photos = photos.map((p) => (p._id === updated._id ? updated : p));
			photoNotice = `Photo « ${photo.name} » remplacée.`;
			await invalidateAll();
		} catch (err) {
			photoError = err instanceof Error ? err.message : 'Erreur lors du remplacement de la photo.';
		} finally {
			busyPhotoId = null;
		}
	}

	function onReplaceChange(photo: PictureDoc, event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (file) {
			replacePhoto(photo, file);
		}
		input.value = '';
	}

	async function setCoverPhoto(photo: PictureDoc) {
		if (busyPhotoId) return;
		clearPhotoMessages();
		busyPhotoId = photo._id;
		try {
			const res = await fetch(`/admin/produits/${encodeURIComponent(data.product._id)}/photos`, {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'setCover', pictureId: photo._id }),
			});
			if (!res.ok) {
				throw new Error(await readApiError(res, 'Impossible de changer la photo principale.'));
			}
			const updated = (await res.json()) as PictureDoc;
			photos = [updated, ...photos.filter((p) => p._id !== updated._id)];
			photoNotice = `« ${photo.name} » est maintenant la photo principale.`;
			await invalidateAll();
		} catch (err) {
			photoError =
				err instanceof Error ? err.message : 'Impossible de changer la photo principale.';
		} finally {
			busyPhotoId = null;
		}
	}

	async function attachFromLibrary(photo: PictureDoc) {
		if (busyPhotoId) return;
		clearPhotoMessages();
		busyPhotoId = photo._id;
		try {
			const res = await fetch(`/admin/produits/${encodeURIComponent(data.product._id)}/photos`, {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'attach', pictureId: photo._id }),
			});
			if (!res.ok) {
				throw new Error(await readApiError(res, "Impossible d'associer cette photo au produit."));
			}
			const updated = (await res.json()) as PictureDoc;
			photos = [...photos, updated];
			availablePhotos = availablePhotos.filter((p) => p._id !== photo._id);
			libraryOpen = false;
			photoNotice = `« ${photo.name} » associée au produit.`;
			await invalidateAll();
		} catch (err) {
			photoError = err instanceof Error ? err.message : "Impossible d'associer cette photo.";
		} finally {
			busyPhotoId = null;
		}
	}

	async function detachPhoto(photo: PictureDoc) {
		if (busyPhotoId) return;
		if (
			!confirm(
				`Retirer « ${photo.name} » de ce produit ?\nLa photo ne sera pas supprimée : elle restera disponible dans la photothèque.`
			)
		) {
			return;
		}
		clearPhotoMessages();
		busyPhotoId = photo._id;
		try {
			const res = await fetch(`/admin/produits/${encodeURIComponent(data.product._id)}/photos`, {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'detach', pictureId: photo._id }),
			});
			if (!res.ok) {
				throw new Error(await readApiError(res, 'Impossible de détacher cette photo.'));
			}
			const updated = (await res.json()) as PictureDoc;
			photos = photos.filter((p) => p._id !== photo._id);
			availablePhotos = [updated, ...availablePhotos];
			photoNotice = `« ${photo.name} » retirée du produit (conservée dans la photothèque).`;
			await invalidateAll();
		} catch (err) {
			photoError = err instanceof Error ? err.message : 'Impossible de détacher cette photo.';
		} finally {
			busyPhotoId = null;
		}
	}

	async function deletePhoto(photo: PictureDoc) {
		if (busyPhotoId) return;
		if (!confirm(`Supprimer définitivement la photo « ${photo.name} » ?`)) {
			return;
		}
		clearPhotoMessages();
		busyPhotoId = photo._id;
		try {
			const res = await fetch(`/admin/produits/${encodeURIComponent(data.product._id)}/photos`, {
				method: 'DELETE',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ pictureId: photo._id }),
			});
			if (!res.ok) {
				throw new Error(await readApiError(res, 'Impossible de supprimer cette photo.'));
			}
			photos = photos.filter((p) => p._id !== photo._id);
			photoNotice = `Photo « ${photo.name} » supprimée.`;
			await invalidateAll();
		} catch (err) {
			photoError = err instanceof Error ? err.message : 'Impossible de supprimer cette photo.';
		} finally {
			busyPhotoId = null;
		}
	}

	function confirmDeleteProduct(event: MouseEvent) {
		if (
			!confirm(
				`Supprimer définitivement le produit « ${data.product.name} » et toutes ses photos (${photos.length}) ?`
			)
		) {
			event.preventDefault();
		}
	}
</script>

<svelte:window onpaste={onPaste} />

<div class="flex flex-col gap-6">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<div class="flex items-center gap-3 text-sm">
			<a href="/admin/produits" class="link">← Retour aux produits</a>
			<span class="text-gray-300">|</span>
			<a href="/admin/pages?pageId=%2Fe-shop" class="link">Page Ventes</a>
		</div>
		{#if data.product.state === 'published'}
			<a
				href="/e-shop/{data.product._id}"
				target="_blank"
				rel="noopener"
				class="link text-sm font-semibold"
			>
				Voir sur la page Ventes ↗
			</a>
		{/if}
	</div>

	<div class="flex flex-wrap items-center justify-between gap-3">
		<div>
			<h1 class="text-2xl font-bold text-sunray">{data.product.name}</h1>
			<p class="text-xs text-gray-400">ID : {data.product._id}</p>
		</div>
		<span class="rounded-full px-3 py-1 text-xs font-semibold {statusBadge.classes}">
			{statusBadge.label}
		</span>
	</div>

	{#if photos.length === 0}
		<div
			role="alert"
			class="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
		>
			<strong>Aucune photo sur ce produit.</strong> Ajoutez une nouvelle image ou choisissez-en une dans
			la photothèque ci-dessous pour qu’il s’affiche correctement dans Ventes.
		</div>
	{/if}

	<div class="grid grid-cols-1 gap-6 lg:grid-cols-5">
		<!-- Product details form -->
		<form
			method="post"
			action="?/update"
			use:enhance
			class="flex flex-col gap-5 rounded-xl border border-gray-200 bg-white p-6 shadow-sm lg:col-span-3"
		>
			<div class="flex items-center justify-between border-b border-gray-100 pb-3">
				<h2 class="text-xl font-bold text-oxford">Informations du produit</h2>
				{#if form?.saved}
					<span class="text-sm font-semibold text-green-600">✓ Modifications enregistrées</span>
				{/if}
			</div>

			{#if form?.error}
				<p
					role="alert"
					class="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
				>
					{form.error}
				</p>
			{/if}

			<label class="flex flex-col gap-1">
				<span class="form-label text-base">Nom</span>
				<input
					type="text"
					name="name"
					class="form-input py-1.5 text-base"
					maxlength="255"
					value={data.product.name}
					required
				/>
			</label>

			<div class="grid grid-cols-1 gap-4 sm:grid-cols-3">
				<label class="flex flex-col gap-1">
					<span class="form-label text-base">Prix (€)</span>
					<input
						type="number"
						name="price"
						min="1"
						step="1"
						class="form-input py-1.5 text-base"
						value={data.product.price}
						required
					/>
				</label>

				<label class="flex flex-col gap-1">
					<span class="form-label text-base">Stock</span>
					<input
						type="number"
						name="stock"
						min="0"
						step="1"
						class="form-input py-1.5 text-base"
						value={data.product.stock}
						required
					/>
				</label>

				<label class="flex flex-col gap-1">
					<span class="form-label text-base">Frais de livraison (€)</span>
					<input
						type="number"
						name="shippingPrice"
						min="0"
						step="0.01"
						class="form-input py-1.5 text-base"
						value={data.product.shippingPrice || 0}
						required
					/>
				</label>
			</div>

			<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
				<label class="flex flex-col gap-1">
					<span class="form-label text-base">Visibilité</span>
					<select name="state" value={data.product.state} class="form-input py-1.5 text-base">
						<option value="draft">Brouillon (privé)</option>
						<option value="published">Public (visible sur Ventes)</option>
					</select>
				</label>

				<label class="flex flex-col gap-1">
					<span class="form-label text-base">Type</span>
					<select name="kind" value={data.product.kind} class="form-input py-1.5 text-base">
						{#each PRODUCT_KINDS as kind (kind)}
							<option value={kind}>{PRODUCT_KIND_LABELS[kind]}</option>
						{/each}
					</select>
				</label>
			</div>

			<label class="flex flex-col gap-1">
				<span class="form-label text-base">Description</span>
				<textarea name="description" rows="7" class="form-input py-2 text-base"
					>{data.product.description}</textarea
				>
			</label>

			<label class="flex items-start gap-2 text-sm text-gray-700">
				<input
					type="checkbox"
					name="canGroupShipping"
					class="form-checkbox mt-0.5 rounded"
					checked={data.product.canGroupShipping || false}
				/>
				<span>
					Peut être groupé avec d’autres articles (seuls les frais de port les plus élevés seront
					facturés)
				</span>
			</label>

			<div class="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-4">
				<button type="submit" class="btn">Enregistrer les modifications</button>
				<button
					type="submit"
					class="btn-red text-sm"
					formaction="?/delete"
					onclick={confirmDeleteProduct}
				>
					Supprimer le produit
				</button>
			</div>
		</form>

		<!-- Integrated Product Photos manager -->
		<section
			class="flex flex-col gap-4 rounded-xl border border-gray-200 bg-white p-6 shadow-sm lg:col-span-2"
		>
			<div class="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
				<div>
					<h2 class="text-xl font-bold text-oxford">
						Photos du produit ({photos.length})
					</h2>
					<p class="text-xs text-gray-500">
						La première photo est utilisée comme couverture sur la page Ventes.
					</p>
				</div>
			</div>

			<div class="flex flex-col gap-2">
				<label
					class="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-gray-300 px-4 py-4 text-center text-sm font-semibold text-gray-600 transition hover:border-sunray hover:text-sunray"
				>
					{#if uploading}
						<span>Envoi en cours…</span>
					{:else}
						<span>+ Ajouter une ou plusieurs photos</span>
						<span class="text-xs font-normal text-gray-400">
							JPEG, PNG, WebP (ou collez avec Ctrl+V) — associées directement à ce produit
						</span>
					{/if}
					<input
						type="file"
						accept={ACCEPTED_IMAGE_INPUT}
						multiple
						class="hidden"
						disabled={uploading}
						onchange={onAddFilesChange}
					/>
				</label>

				<button
					type="button"
					class="rounded-xl border border-gray-200 px-3 py-2 text-sm font-semibold text-oxford transition hover:border-sunray hover:text-sunray"
					onclick={() => {
						librarySearch = '';
						libraryOpen = true;
					}}
				>
					Choisir une photo existante dans la photothèque ({availablePhotos.length})
				</button>
			</div>

			{#if photoNotice}
				<p class="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-700">
					✓ {photoNotice}
				</p>
			{/if}

			{#if photoError}
				<p
					role="alert"
					class="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
				>
					{photoError}
				</p>
			{/if}

			{#if photos.length === 0}
				<div
					class="rounded-xl border border-dashed border-gray-200 p-6 text-center text-sm text-gray-400"
				>
					Aucune photo associée à ce produit.
				</div>
			{:else}
				<div class="flex flex-col gap-3">
					{#each photos as photo, index (photo._id)}
						{@const isBusy = busyPhotoId === photo._id}
						<div class="flex flex-col gap-3 rounded-xl border border-gray-200 bg-gray-50/50 p-3">
							<div class="flex gap-3">
								<a
									href="/admin/photos/{photo._id}"
									class="relative flex aspect-[4/3] w-28 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-gray-200 bg-gray-100 p-1"
								>
									<PictureComponent
										picture={photo}
										fill
										sizes="120px"
										class="h-full w-full object-contain"
									/>
								</a>
								<div class="flex min-w-0 flex-1 flex-col gap-1">
									<div class="flex items-center gap-2">
										{#if index === 0}
											<span
												class="shrink-0 rounded-full bg-sunray px-2 py-0.5 text-[11px] font-bold text-white"
											>
												Principale
											</span>
										{/if}
										<a
											href="/admin/photos/{photo._id}"
											class="truncate text-sm font-semibold text-oxford hover:underline"
											title={photo.name}
										>
											{photo.name}
										</a>
									</div>
									<span class="text-xs text-gray-400">
										{photo.storage.original.width} × {photo.storage.original.height} px
									</span>
								</div>
							</div>

							<div
								class="flex flex-wrap items-center gap-2 border-t border-gray-200/70 pt-2 text-xs"
							>
								<label
									class="cursor-pointer rounded-lg border border-gray-300 bg-white px-2.5 py-1 font-semibold text-oxford transition hover:border-sunray hover:text-sunray {isBusy
										? 'pointer-events-none opacity-50'
										: ''}"
								>
									{isBusy ? 'Traitement…' : 'Remplacer'}
									<input
										type="file"
										accept={ACCEPTED_IMAGE_INPUT}
										class="hidden"
										disabled={isBusy}
										onchange={(e) => onReplaceChange(photo, e)}
									/>
								</label>

								{#if index > 0}
									<button
										type="button"
										class="rounded-lg border border-gray-300 bg-white px-2.5 py-1 font-semibold text-oxford transition hover:border-sunray hover:text-sunray disabled:opacity-50"
										disabled={isBusy}
										onclick={() => setCoverPhoto(photo)}
									>
										Définir principale
									</button>
								{/if}

								<a
									href="/admin/photos/{photo._id}"
									class="rounded-lg border border-gray-300 bg-white px-2.5 py-1 font-semibold text-gray-700 transition hover:border-sunray"
								>
									Détails
								</a>

								<button
									type="button"
									class="rounded-lg border border-gray-300 bg-white px-2.5 py-1 font-semibold text-gray-600 transition hover:border-gray-400 disabled:opacity-50"
									disabled={isBusy}
									onclick={() => detachPhoto(photo)}
								>
									Détacher
								</button>

								<button
									type="button"
									class="ml-auto rounded-lg border border-red-200 bg-white px-2.5 py-1 font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-50"
									disabled={isBusy}
									onclick={() => deletePhoto(photo)}
								>
									Supprimer
								</button>
							</div>
						</div>
					{/each}
				</div>
			{/if}
		</section>
	</div>
</div>

<!-- Existing library photo picker modal -->
{#if libraryOpen}
	<div class="fixed inset-0 z-50 flex items-center justify-center p-4">
		<button
			type="button"
			class="absolute inset-0 bg-black/50"
			aria-label="Fermer"
			onclick={() => (libraryOpen = false)}
		></button>
		<div
			class="relative flex max-h-[85vh] w-full max-w-3xl flex-col gap-4 overflow-hidden rounded-2xl bg-white p-5 shadow-xl"
		>
			<div class="flex items-center gap-3">
				<h3 class="shrink-0 text-lg font-bold text-oxford">Associer une photo existante</h3>
				<input
					type="search"
					placeholder="Rechercher dans la photothèque…"
					class="form-input py-1 text-base"
					bind:value={librarySearch}
				/>
				<button
					type="button"
					class="ml-auto text-3xl leading-none text-gray-400 hover:text-gray-600"
					aria-label="Fermer"
					onclick={() => (libraryOpen = false)}
				>
					×
				</button>
			</div>

			{#if filteredLibrary.length === 0}
				<p class="py-8 text-center text-sm text-gray-500">
					Aucune photo disponible dans la photothèque.
				</p>
			{:else}
				<div class="grid grid-cols-2 gap-3 overflow-y-auto sm:grid-cols-3 md:grid-cols-4">
					{#each filteredLibrary as photo (photo._id)}
						<button
							type="button"
							class="flex flex-col overflow-hidden rounded-lg border border-gray-200 text-left transition hover:border-sunray disabled:opacity-50"
							disabled={busyPhotoId !== null}
							onclick={() => attachFromLibrary(photo)}
						>
							<div class="flex aspect-[4/3] w-full items-center justify-center bg-gray-100 p-1">
								<PictureComponent
									picture={photo}
									fill
									sizes="180px"
									class="h-full w-full object-contain"
								/>
							</div>
							<span class="truncate p-1.5 text-xs font-medium text-gray-700">{photo.name}</span>
						</button>
					{/each}
				</div>
			{/if}
		</div>
	</div>
{/if}
