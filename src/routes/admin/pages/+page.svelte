<script lang="ts">
	import { onDestroy } from 'svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import Picture from '$lib/components/Picture.svelte';
	import type { Page } from '$lib/types/Page';
	import type { Picture as PictureDoc } from '$lib/types/Picture';
	import { typedKeys } from '$lib/utils/typedKeys';
	import { ACCEPTED_IMAGE_INPUT, suggestPhotoName } from '$lib/utils/photoUpload';
	import { readApiError, uploadPendingImage } from '$lib/utils/clientPhotoUpload';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const PAGE_ORDER = [
		'/',
		'/atelier',
		'/realisations',
		'/e-shop',
		'/tissus-et-finitions',
		'/tarifs',
		'/contact',
	];

	const PAGE_META: Record<string, { label: string; description: string }> = {
		'/': {
			label: 'Accueil',
			description: 'Texte de présentation, blocs mis en avant et galerie de la page d’accueil.',
		},
		'/atelier': {
			label: "L'Atelier",
			description: 'Textes de présentation et photos de votre atelier.',
		},
		'/realisations': {
			label: 'Réalisations',
			description: 'Galerie de vos réalisations avec leurs légendes.',
		},
		'/e-shop': {
			label: 'Ventes',
			description: 'Produits de la boutique en ligne et image de bannière de la page.',
		},
		'/tissus-et-finitions': {
			label: 'Tissus et finitions',
			description: 'Galerie photo des tissus, finitions et matières proposées.',
		},
		'/tarifs': {
			label: 'Tarifs',
			description: 'Mentions tarifaires et exemples de tarifs avec photos.',
		},
		'/contact': {
			label: 'Contact',
			description: 'Message d’introduction, horaires d’ouverture et photo de couverture.',
		},
	};

	const SECTION_LABELS: Record<string, string> = {
		realisation: 'Réalisations',
		photo: 'Photos',
		tarif: 'Grille de tarifs',
		texte: 'Textes',
	};

	const FIELD_LABELS: Record<string, string> = {
		'search-engine-description': 'Description Google (SEO)',
		background: 'Image de bannière (fond de page)',
		'eshop-description': "Texte d'introduction des ventes",
		'e-shop': 'Image « Ventes »',
		'photo-garde': 'Photo de couverture',
		discover: 'Image « Découvrir »',
		move: 'Image « Déplacement »',
		presentation: 'Présentation',
		'pricing-disclaimer-title': 'Titre de l’encadré',
		'pricing-disclaimer-fabric': 'Mention tissus',
		'pricing-disclaimer-finishing': 'Mention finitions',
		'pricing-disclaimer-supplies': 'Mention fournitures',
		'pricing-disclaimer-note': 'Note de bas de page',
		'horaires-lundi': 'Lundi',
		'horaires-mardi': 'Mardi',
		'horaires-mercredi': 'Mercredi',
		'horaires-jeudi': 'Jeudi',
		'horaires-vendredi': 'Vendredi',
		description: 'Texte d’introduction',
	};

	const cmsPages = $derived.by(() => {
		const list = [...(data.pages as Page[])];
		return list.sort((a, b) => {
			const ia = PAGE_ORDER.indexOf(a._id);
			const ib = PAGE_ORDER.indexOf(b._id);
			if (ia === -1 && ib === -1) return a.name.localeCompare(b.name, 'fr');
			if (ia === -1) return 1;
			if (ib === -1) return -1;
			return ia - ib;
		});
	});

	let cmsPhotos = $state<PictureDoc[]>(data.photos);
	const eshopProducts = $derived(data.products);
	const eshopStats = $derived({
		active: eshopProducts.filter((p) => p.state === 'published' && p.stock > 0).length,
		draft: eshopProducts.filter((p) => p.state === 'draft').length,
		soldOut: eshopProducts.filter((p) => p.state === 'published' && p.stock === 0).length,
	});

	const requestedId = $derived(page.url.searchParams.get('pageId'));
	const selectedPage = $derived(cmsPages.find((p) => p._id === requestedId) ?? cmsPages[0] ?? null);
	const selectedId = $derived(selectedPage?._id ?? null);

	type SaveState = 'saving' | 'saved' | 'error';
	let saveStates = $state<Record<string, SaveState>>({});

	// Local edits (keyed by page+kind+key) take precedence over the server value, so that
	// debounced/blur saves and item swaps are reflected immediately without a full reload.
	let overrides = $state<Record<string, string>>({});
	const lastSavedValues: Record<string, string> = {};
	const pendingTimers: Record<string, ReturnType<typeof setTimeout>> = {};

	onDestroy(() => {
		for (const timer of Object.values(pendingTimers)) {
			clearTimeout(timer);
		}
	});

	const globalSaveStatus = $derived.by((): 'saving' | 'error' | 'saved' => {
		const values = Object.values(saveStates);
		if (values.includes('error')) return 'error';
		if (values.includes('saving')) return 'saving';
		return 'saved';
	});

	function pageLabel(p: Page) {
		return PAGE_META[p._id]?.label ?? p.name;
	}

	function pageDescription(p: Page) {
		return PAGE_META[p._id]?.description ?? '';
	}

	function sectionLabel(key: string) {
		return SECTION_LABELS[key] ?? humanize(key);
	}

	function pageBadge(p: Page): string {
		if (p._id === '/e-shop') {
			return `${eshopProducts.length} produit${eshopProducts.length > 1 ? 's' : ''}`;
		}
		if (p._id === '/contact') {
			return 'Horaires';
		}
		if (p._id === '/tarifs') {
			const count = typedKeys(p.text).filter(
				(k) => String(k).endsWith('-titre') && Boolean(valueOf(p, 'text', String(k)))
			).length;
			return `${count} tarif${count > 1 ? 's' : ''}`;
		}
		const pictureCount = typedKeys(p.pictures).filter((k) =>
			Boolean(valueOf(p, 'picture', String(k)))
		).length;
		if (p._id === '/realisations') {
			return `${pictureCount} photo${pictureCount > 1 ? 's' : ''}`;
		}
		return `${pictureCount} photo${pictureCount > 1 ? 's' : ''}`;
	}

	type Field = { kind: 'text' | 'picture'; key: string };
	type Item = { key: string; number: string; fields: Field[] };
	type Section = { key: string; repeated: boolean; hasText: boolean; items: Item[] };

	function fieldId(pageId: string, kind: Field['kind'], key: string) {
		return `${pageId}:${kind}:${key}`;
	}

	function humanize(key: string) {
		if (key in FIELD_LABELS) {
			return FIELD_LABELS[key];
		}
		const spaced = key.replace(/-/g, ' ').trim();
		return spaced.charAt(0).toUpperCase() + spaced.slice(1);
	}

	function isShort(key: string) {
		return (
			key.endsWith('-prix') ||
			key.endsWith('-titre') ||
			key.startsWith('horaires-') ||
			key === 'pricing-disclaimer-fabric' ||
			key === 'pricing-disclaimer-finishing' ||
			key === 'pricing-disclaimer-supplies' ||
			key === 'pricing-disclaimer-title'
		);
	}

	function isSeoKey(key: string) {
		return key === 'search-engine-description';
	}

	function pictureFor(id: string | null | undefined) {
		return cmsPhotos.find((p) => p._id === id);
	}

	function suffixOf(field: Field, itemKey: string) {
		return field.key.startsWith(itemKey) ? field.key.slice(itemKey.length).replace(/^-/, '') : '';
	}

	// The label of a field inside an item: the part after the item key (e.g. "titre", "prix"),
	// or a generic label when the field *is* the item.
	function roleLabel(field: Field, itemKey: string) {
		const rest = suffixOf(field, itemKey);
		if (rest) {
			return humanize(rest);
		}
		return field.kind === 'picture' ? 'Image' : 'Texte';
	}

	function valueOf(p: Page, kind: Field['kind'], key: string) {
		const override = overrides[fieldId(p._id, kind, key)];
		if (override !== undefined) {
			return override;
		}
		return kind === 'text' ? p.text[key] : p.pictures[key];
	}

	// Build a two-level grouping:
	//  - an "item" gathers fields sharing a base key (e.g. titre + prix, or a text + its image)
	//  - a "section" gathers items sharing a base (e.g. all "realisation-N", all "coussin-N")
	function buildSections(p: Page): Section[] {
		const fields: Field[] = [
			...typedKeys(p.text).map((key) => ({ kind: 'text' as const, key: key as string })),
			...typedKeys(p.pictures).map((key) => ({ kind: 'picture' as const, key: key as string })),
		];

		// Local grouping accumulator, not persistent reactive state.
		// eslint-disable-next-line svelte/prefer-svelte-reactivity
		const itemsMap = new Map<string, Item>();
		for (const field of fields) {
			const itemKey = field.key.replace(/-(titre|prix|details)$/, '');
			let item = itemsMap.get(itemKey);
			if (!item) {
				item = { key: itemKey, number: '', fields: [] };
				itemsMap.set(itemKey, item);
			}
			item.fields.push(field);
		}

		// Local grouping accumulator, not persistent reactive state.
		// eslint-disable-next-line svelte/prefer-svelte-reactivity
		const sectionsMap = new Map<string, Section>();
		for (const item of itemsMap.values()) {
			const sectionKey = item.key.replace(/-\d+$/, '');
			item.number = item.key.startsWith(sectionKey)
				? item.key.slice(sectionKey.length).replace(/^-/, '')
				: '';
			let section = sectionsMap.get(sectionKey);
			if (!section) {
				section = { key: sectionKey, repeated: false, hasText: false, items: [] };
				sectionsMap.set(sectionKey, section);
			}
			section.items.push(item);
		}

		const sections = [...sectionsMap.values()];
		for (const section of sections) {
			section.hasText = section.items.some((it) => it.fields.some((f) => f.kind === 'text'));
			section.repeated =
				section.items.length > 1 || section.items.some((it) => it.key !== section.key);
			// Bare item (the category image) first, then numeric order.
			section.items.sort((a, b) => {
				const na = a.number === '' ? -1 : parseInt(a.number, 10);
				const nb = b.number === '' ? -1 : parseInt(b.number, 10);
				return na - nb;
			});
		}
		return sections;
	}

	const baseSections = $derived(selectedPage ? buildSections(selectedPage) : []);

	// Locally-revealed extra rows (so "+ add" works even past the prepared range).
	let drafts = $state<Record<string, true>>({});

	function draftId(pageId: string, itemKey: string) {
		return `${pageId}::${itemKey}`;
	}

	function itemFilled(p: Page, item: Item) {
		return item.fields.some((f) => {
			const value = valueOf(p, f.kind, f.key);
			return value !== undefined && value !== null && value !== '';
		});
	}

	// Build a fresh item (not present in the data yet) from a section's template item.
	function makeItem(sectionKey: string, num: string, template: Item): Item {
		return {
			key: `${sectionKey}-${num}`,
			number: num,
			fields: template.fields.map((f) => {
				const suffix = suffixOf(f, template.key);
				return {
					kind: f.kind,
					key: suffix ? `${sectionKey}-${num}-${suffix}` : `${sectionKey}-${num}`,
				};
			}),
		};
	}

	// Only show items that have content (or were just added), plus any draft rows.
	const sections = $derived.by((): Section[] => {
		const p = selectedPage;
		if (!p) {
			return [];
		}
		return baseSections.map((section) => {
			if (!section.repeated) {
				return section;
			}
			const bare = section.items.filter((it) => it.number === '');
			const dataNumbered = section.items.filter((it) => it.number !== '');
			const template = dataNumbered[0] ?? section.items[0];

			const shown = dataNumbered.filter(
				(it) => itemFilled(p, it) || drafts[draftId(p._id, it.key)]
			);
			const shownNumbers = new Set(shown.map((it) => parseInt(it.number, 10)));

			const extras: Item[] = [];
			const prefix = `${p._id}::`;
			for (const id of Object.keys(drafts)) {
				if (!id.startsWith(prefix)) {
					continue;
				}
				const itemKey = id.slice(prefix.length);
				if (itemKey.replace(/-\d+$/, '') !== section.key) {
					continue;
				}
				const num = itemKey.slice(section.key.length).replace(/^-/, '');
				if (!num || shownNumbers.has(parseInt(num, 10))) {
					continue;
				}
				extras.push(makeItem(section.key, num, template));
			}

			const numbered = [...shown, ...extras].sort(
				(a, b) => parseInt(a.number, 10) - parseInt(b.number, 10)
			);
			return { ...section, items: [...bare, ...numbered] };
		});
	});

	// The reorderable items of a section (those carrying a numeric index).
	function numberedItems(section: Section) {
		return section.items.filter((it) => it.number !== '');
	}

	// Reveal the lowest free index in a section as a new editable row.
	function addItem(p: Page, section: Section) {
		const used = new Set(numberedItems(section).map((it) => parseInt(it.number, 10)));
		let num = 1;
		while (used.has(num)) {
			num++;
		}
		drafts[draftId(p._id, `${section.key}-${num}`)] = true;
	}

	// Clear an item's content (so it disappears) and drop any draft entry.
	function removeItem(p: Page, item: Item) {
		if (!confirm('Supprimer cet élément ? Son contenu sera effacé.')) {
			return;
		}
		for (const f of item.fields) {
			const value = valueOf(p, f.kind, f.key);
			if (value !== undefined && value !== null && value !== '') {
				save(p._id, f.kind, f.key, '');
			}
		}
		delete drafts[draftId(p._id, item.key)];
	}

	function cancelPendingSave(id: string) {
		if (pendingTimers[id]) {
			clearTimeout(pendingTimers[id]);
			delete pendingTimers[id];
		}
	}

	function scheduleSave(pageId: string, kind: Field['kind'], key: string, value: string) {
		const id = fieldId(pageId, kind, key);
		overrides[id] = value;
		cancelPendingSave(id);
		pendingTimers[id] = setTimeout(() => {
			delete pendingTimers[id];
			save(pageId, kind, key, value);
		}, 800);
	}

	async function save(pageId: string, kind: Field['kind'], key: string, value: string) {
		const id = fieldId(pageId, kind, key);
		cancelPendingSave(id);
		const normalized = value.replaceAll('\r', '');
		overrides[id] = normalized;
		if (lastSavedValues[id] === normalized && saveStates[id] !== 'error') {
			return;
		}
		saveStates[id] = 'saving';
		try {
			const res = await fetch('/admin/pages/' + encodeURIComponent(pageId), {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ type: kind, key, value: normalized }),
			});
			if (!res.ok) {
				throw new Error('save failed');
			}
			lastSavedValues[id] = normalized;
			saveStates[id] = 'saved';
			setTimeout(() => {
				if (saveStates[id] === 'saved') {
					delete saveStates[id];
				}
			}, 2500);
		} catch {
			saveStates[id] = 'error';
		}
	}

	// Swap every matching field (by role) between two items — i.e. move one up/down.
	function swapItems(p: Page, a: Item, b: Item) {
		const bByRole = new Map(b.fields.map((f) => [`${f.kind}:${suffixOf(f, b.key)}`, f]));
		for (const fa of a.fields) {
			const fb = bByRole.get(`${fa.kind}:${suffixOf(fa, a.key)}`);
			if (!fb) {
				continue;
			}
			const va = valueOf(p, fa.kind, fa.key) ?? '';
			const vb = valueOf(p, fb.kind, fb.key) ?? '';
			save(p._id, fa.kind, fa.key, vb);
			save(p._id, fb.kind, fb.key, va);
		}
	}

	function moveItem(p: Page, section: Section, item: Item, direction: -1 | 1) {
		const list = numberedItems(section);
		const target = list[list.indexOf(item) + direction];
		if (target) {
			swapItems(p, item, target);
		}
	}

	// ---- Image picker / upload ----------------------------------------------
	// The open picker is reflected in the URL (?picker=<field key>) so it survives
	// reloads, is shareable, and the browser Back button closes it.
	let pickerSearch = $state('');
	let pickerError = $state('');
	let uploading = $state<Record<string, boolean>>({});

	const picker = $derived.by(() => {
		const key = page.url.searchParams.get('picker');
		return key && selectedId ? { pageId: selectedId, key } : null;
	});

	const filteredPhotos = $derived.by(() => {
		const term = pickerSearch.trim().toLowerCase();
		return term ? cmsPhotos.filter((p) => p.name.toLowerCase().includes(term)) : cmsPhotos;
	});

	function openPicker(key: string) {
		pickerSearch = '';
		pickerError = '';
		const url = new URL(page.url);
		if (selectedId && !url.searchParams.get('pageId')) {
			url.searchParams.set('pageId', selectedId);
		}
		url.searchParams.set('picker', key);
		goto(url, { keepFocus: true, noScroll: true });
	}

	function closePicker() {
		const url = new URL(page.url);
		url.searchParams.delete('picker');
		goto(url, { keepFocus: true, noScroll: true, replaceState: true });
	}

	function choosePicture(photoId: string) {
		if (picker) {
			save(picker.pageId, 'picture', picker.key, photoId);
		}
		closePicker();
	}

	function onFileChange(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (file) {
			importPicture(file);
		}
		input.value = '';
	}

	// Paste an image (Ctrl/Cmd+V) while the picker is open to upload it.
	function onPaste(event: ClipboardEvent) {
		if (!picker) {
			return;
		}
		for (const item of event.clipboardData?.items ?? []) {
			if (item.type.startsWith('image/')) {
				const file = item.getAsFile();
				if (file) {
					event.preventDefault();
					importPicture(file);
					return;
				}
			}
		}
	}

	// Presign → upload to S3 → generate the Picture → select it.
	async function importPicture(file: File) {
		if (!picker) {
			return;
		}
		const suggestion = suggestPhotoName(file.name);
		const name = prompt("Nom de l'image :", suggestion)?.trim();
		if (!name) {
			return;
		}
		const id = fieldId(picker.pageId, 'picture', picker.key);
		pickerError = '';
		uploading[id] = true;
		try {
			const photoId = await uploadPendingImage(file, name);

			const generated = await fetch('/admin/pages/photo', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ photoId }),
			});
			if (!generated.ok) {
				throw new Error(await readApiError(generated, "La photo n'a pas pu être enregistrée."));
			}
			const picture: PictureDoc = await generated.json();

			cmsPhotos = [picture, ...cmsPhotos];
			choosePicture(picture._id);
		} catch (err) {
			pickerError = err instanceof Error ? err.message : "Erreur lors de l'import de l'image.";
		} finally {
			uploading[id] = false;
		}
	}

	// Group standalone fields into clear visual sections while keeping repeated sections intact.
	const pageLayout = $derived.by(() => {
		const standaloneFields = sections
			.filter((s) => !s.repeated)
			.flatMap((s) => s.items.flatMap((it) => it.fields));

		const seoField = standaloneFields.find((f) => f.kind === 'text' && isSeoKey(f.key)) ?? null;
		const horairesFields = standaloneFields.filter(
			(f) => f.kind === 'text' && f.key.startsWith('horaires-')
		);
		const disclaimerFields = standaloneFields.filter(
			(f) => f.kind === 'text' && f.key.startsWith('pricing-disclaimer-')
		);
		const textFields = standaloneFields.filter(
			(f) =>
				f.kind === 'text' &&
				!isSeoKey(f.key) &&
				!f.key.startsWith('horaires-') &&
				!f.key.startsWith('pricing-disclaimer-')
		);
		const pictureFields = standaloneFields.filter((f) => f.kind === 'picture');
		const repeatedSections = sections.filter((s) => s.repeated);

		return {
			seoField,
			horairesFields,
			disclaimerFields,
			textFields,
			pictureFields,
			repeatedSections,
		};
	});
</script>

{#snippet saveBadge(id: string)}
	{#if saveStates[id] === 'saving'}
		<span class="text-xs font-semibold text-amber-800">Enregistrement…</span>
	{:else if saveStates[id] === 'saved'}
		<span class="text-xs font-semibold text-green-700">✓ Enregistré</span>
	{:else if saveStates[id] === 'error'}
		<span class="text-xs font-semibold text-red-700">⚠ Erreur</span>
	{/if}
{/snippet}

{#snippet moveControls(p: Page, section: Section, item: Item)}
	{@const list = numberedItems(section)}
	{@const idx = list.indexOf(item)}
	{#if item.number && list.length > 1}
		<div class="flex shrink-0 gap-1 sm:flex-col">
			<button
				type="button"
				class="rounded border border-gray-300 bg-white px-2 py-0.5 leading-none text-gray-700 transition hover:bg-gray-100 disabled:opacity-30"
				disabled={idx <= 0}
				title="Monter"
				aria-label="Monter"
				onclick={() => moveItem(p, section, item, -1)}
			>
				↑
			</button>
			<button
				type="button"
				class="rounded border border-gray-300 bg-white px-2 py-0.5 leading-none text-gray-700 transition hover:bg-gray-100 disabled:opacity-30"
				disabled={idx >= list.length - 1}
				title="Descendre"
				aria-label="Descendre"
				onclick={() => moveItem(p, section, item, 1)}
			>
				↓
			</button>
		</div>
	{/if}
{/snippet}

{#snippet removeButton(p: Page, item: Item)}
	{#if item.number}
		<button
			type="button"
			class="self-start rounded border border-red-300 bg-white px-2 py-0.5 leading-none text-red-700 transition hover:bg-red-50"
			title="Supprimer"
			aria-label="Supprimer"
			onclick={() => removeItem(p, item)}
		>
			✕
		</button>
	{/if}
{/snippet}

{#snippet addButton(p: Page, section: Section)}
	<button
		type="button"
		class="self-start rounded-lg border-2 border-dashed border-gray-400 px-4 py-2 text-sm font-semibold text-oxford transition hover:border-sunray hover:bg-amber-50/50 hover:text-oxford"
		onclick={() => addItem(p, section)}
	>
		+ Ajouter
	</button>
{/snippet}

{#snippet textControl(p: Page, key: string, long: boolean)}
	{#if long}
		<textarea
			name="{p._id}_text_{key}"
			rows="4"
			class="form-input border-gray-300 bg-white py-2 text-base text-gray-900 focus:border-oxford focus:ring-oxford"
			value={valueOf(p, 'text', key) ?? ''}
			oninput={(event) => scheduleSave(p._id, 'text', key, event.currentTarget.value)}
			onblur={(event) => save(p._id, 'text', key, event.currentTarget.value)}
		></textarea>
	{:else}
		<input
			type="text"
			name="{p._id}_text_{key}"
			class="form-input border-gray-300 bg-white py-1.5 text-base text-gray-900 focus:border-oxford focus:ring-oxford"
			value={valueOf(p, 'text', key) ?? ''}
			oninput={(event) => scheduleSave(p._id, 'text', key, event.currentTarget.value)}
			onblur={(event) => save(p._id, 'text', key, event.currentTarget.value)}
		/>
	{/if}
{/snippet}

{#snippet pictureControl(p: Page, key: string)}
	{@const current = pictureFor(valueOf(p, 'picture', key))}
	<button
		type="button"
		class="group relative flex h-36 w-full items-center justify-center overflow-hidden rounded-lg border border-gray-300 bg-gray-100"
		title="Choisir une image"
		onclick={() => openPicker(key)}
	>
		{#if current}
			<Picture
				picture={current}
				fill
				sizes="(max-width: 640px) 90vw, 280px"
				class="h-full w-full object-contain"
			/>
		{:else}
			<span class="text-sm font-medium text-gray-600">Choisir une image…</span>
		{/if}
		<span
			class="absolute inset-0 hidden items-center justify-center bg-oxford/70 text-sm font-semibold text-white group-hover:flex"
		>
			Changer
		</span>
	</button>
	<div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
		<button type="button" class="link font-medium" onclick={() => openPicker(key)}>
			Choisir / importer
		</button>
		{#if current}
			<a href="/admin/photos/{current._id}" class="text-oxford underline hover:text-sunray">
				Détails
			</a>
			<button
				type="button"
				class="font-medium text-red-700 hover:underline"
				onclick={() => save(p._id, 'picture', key, '')}
			>
				Retirer
			</button>
		{/if}
	</div>
{/snippet}

{#snippet itemRow(p: Page, section: Section, item: Item)}
	{@const textFields = item.fields.filter((f) => f.kind === 'text')}
	{@const pictureFields = item.fields.filter((f) => f.kind === 'picture')}
	{@const allShort = textFields.every((f) => isShort(f.key))}
	<div class="flex flex-col gap-4 rounded-xl border border-gray-200 bg-gray-50 p-4 sm:flex-row">
		{@render moveControls(p, section, item)}
		{#if item.number}
			<div class="shrink-0 pt-1 text-sm font-bold text-oxford sm:w-8">#{item.number}</div>
		{/if}
		{#if textFields.length > 0}
			<div class="grid flex-1 gap-3 {textFields.length > 1 && allShort ? 'sm:grid-cols-2' : ''}">
				{#each textFields as field (field.key)}
					{@const id = fieldId(p._id, 'text', field.key)}
					<label class="flex flex-col gap-1">
						<span class="form-label flex items-center gap-2 text-base">
							{roleLabel(field, item.key)}
							{@render saveBadge(id)}
						</span>
						{@render textControl(p, field.key, !isShort(field.key))}
					</label>
				{/each}
			</div>
		{/if}
		{#each pictureFields as field (field.key)}
			{@const id = fieldId(p._id, 'picture', field.key)}
			<div class="flex flex-col gap-1 sm:w-56">
				<span class="form-label flex items-center gap-2 text-base">
					{roleLabel(field, item.key)}
					{@render saveBadge(id)}
				</span>
				{@render pictureControl(p, field.key)}
			</div>
		{/each}
		{@render removeButton(p, item)}
	</div>
{/snippet}

<svelte:window onpaste={onPaste} />

<div class="flex flex-col gap-6">
	<div>
		<h1 class="mb-1 text-2xl font-bold text-sunray">Pages du site</h1>
		<p class="text-gray-700">
			Modifiez les textes et photos de chaque page. Les changements sont enregistrés
			automatiquement.
		</p>
	</div>

	<div class="grid grid-cols-1 gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
		<!-- Sidebar page navigation (matches public site menu order) -->
		<nav
			aria-label="Pages du site"
			class="flex flex-wrap gap-2 lg:sticky lg:top-20 lg:flex-col lg:self-start"
		>
			{#each cmsPages as p (p._id)}
				{@const active = p._id === selectedId}
				<a
					href="?pageId={encodeURIComponent(p._id)}"
					class="flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-semibold transition {active
						? 'border-oxford bg-oxford text-white shadow-sm'
						: 'border-gray-300 bg-white text-oxford hover:border-sunray hover:bg-amber-50/40'}"
				>
					<span class="truncate">{pageLabel(p)}</span>
					<span
						class="shrink-0 rounded-full px-2 py-0.5 text-xs font-bold {active
							? 'bg-sunray text-oxford'
							: 'bg-gray-100 text-gray-700'}"
					>
						{pageBadge(p)}
					</span>
				</a>
			{/each}
		</nav>

		{#if selectedPage}
			{@const p = selectedPage}
			<section class="flex flex-col gap-8 rounded-xl border border-gray-300 bg-white p-6 shadow-sm">
				<header
					class="flex flex-wrap items-start justify-between gap-3 border-b border-gray-200 pb-4"
				>
					<div>
						<div class="flex flex-wrap items-center gap-3">
							<h2 class="text-2xl font-bold text-oxford">{pageLabel(p)}</h2>
							{#if globalSaveStatus === 'saving'}
								<span
									class="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900"
								>
									Enregistrement…
								</span>
							{:else if globalSaveStatus === 'error'}
								<span
									class="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800"
								>
									⚠ Erreur d’enregistrement
								</span>
							{:else}
								<span
									class="rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-800"
								>
									✓ Tout est enregistré
								</span>
							{/if}
						</div>
						{#if pageDescription(p)}
							<p class="mt-1 text-sm text-gray-700">{pageDescription(p)}</p>
						{/if}
					</div>
					<a
						href={p._id}
						target="_blank"
						rel="noopener"
						class="rounded-3xl border border-gray-300 bg-white px-4 py-1.5 text-sm font-semibold text-oxford transition hover:border-sunray hover:text-sunray"
					>
						Voir la page ↗
					</a>
				</header>

				{#if p._id === '/e-shop'}
					<div class="flex flex-col gap-4 rounded-xl border border-sunray/60 bg-amber-50/70 p-5">
						<div class="flex flex-wrap items-start justify-between gap-3">
							<div>
								<h3 class="text-lg font-bold text-oxford">Produits affichés sur la page Ventes</h3>
								<p class="mt-1 text-sm text-gray-700">
									Les articles de la boutique se gèrent dans l’onglet
									<a href="/admin/produits" class="link font-semibold">Ventes / Produits</a>.
									Cliquez sur un article pour modifier son prix, son stock ou ses photos.
								</p>
							</div>
							<div class="flex flex-wrap items-center gap-2">
								<a href="/admin/produits/nouveau" class="btn-sunray text-sm">+ Nouveau produit</a>
								<a href="/admin/produits" class="btn text-sm">Gérer tous les produits →</a>
							</div>
						</div>

						<div class="flex flex-wrap gap-2 text-xs font-semibold">
							<span class="rounded-full bg-green-100 px-3 py-1 text-green-900">
								{eshopStats.active} en vente
							</span>
							<span class="rounded-full bg-yellow-100 px-3 py-1 text-yellow-900">
								{eshopStats.draft} brouillon{eshopStats.draft > 1 ? 's' : ''}
							</span>
							<span class="rounded-full bg-red-100 px-3 py-1 text-red-900">
								{eshopStats.soldOut} épuisé{eshopStats.soldOut > 1 ? 's' : ''}
							</span>
						</div>

						{#if eshopProducts.length > 0}
							<div class="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
								{#each eshopProducts.slice(0, 12) as product (product._id)}
									<a
										href="/admin/produits/{product._id}"
										class="group flex flex-col overflow-hidden rounded-lg border border-gray-300 bg-white transition hover:border-sunray hover:shadow-sm"
									>
										<div
											class="relative flex aspect-square items-center justify-center overflow-hidden bg-gray-100"
										>
											{#if product.coverPhoto}
												<Picture
													picture={product.coverPhoto}
													fill
													sizes="160px"
													class="h-full w-full object-cover transition group-hover:scale-105"
												/>
											{:else}
												<span class="px-2 text-center text-xs font-medium text-gray-600">
													Sans photo
												</span>
											{/if}
											{#if product.state === 'draft'}
												<span
													class="absolute right-1 top-1 rounded bg-yellow-600 px-1.5 py-0.5 text-[10px] font-bold text-white"
												>
													Brouillon
												</span>
											{:else if product.stock === 0}
												<span
													class="absolute right-1 top-1 rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white"
												>
													Épuisé
												</span>
											{:else}
												<span
													class="absolute right-1 top-1 rounded bg-green-700 px-1.5 py-0.5 text-[10px] font-bold text-white"
												>
													×{product.stock}
												</span>
											{/if}
										</div>
										<div class="p-2">
											<div class="truncate text-xs font-semibold text-oxford">{product.name}</div>
											<div class="text-xs font-medium text-gray-700">{product.price} €</div>
										</div>
									</a>
								{/each}
							</div>
							{#if eshopProducts.length > 12}
								<a href="/admin/produits" class="link self-start text-sm font-semibold">
									Voir les {eshopProducts.length - 12} autres produits →
								</a>
							{/if}
						{:else}
							<p class="text-sm text-gray-700">Aucun produit créé pour le moment.</p>
						{/if}
					</div>
				{/if}

				<!-- Standalone text fields -->
				{#if pageLayout.textFields.length > 0}
					<div class="flex flex-col gap-5">
						{#each pageLayout.textFields as field (field.key)}
							{@const id = fieldId(p._id, 'text', field.key)}
							<label class="flex flex-col gap-1.5">
								<span class="form-label flex items-center gap-2 text-base">
									{humanize(field.key)}
									{@render saveBadge(id)}
								</span>
								{@render textControl(p, field.key, !isShort(field.key))}
							</label>
						{/each}
					</div>
				{/if}

				<!-- Grouped Contact opening hours -->
				{#if pageLayout.horairesFields.length > 0}
					<div class="flex flex-col gap-3 rounded-xl border border-gray-200 bg-gray-50 p-4">
						<h3 class="text-sm font-bold uppercase tracking-wide text-oxford">
							Horaires d’ouverture
						</h3>
						<div class="grid gap-3 sm:grid-cols-2">
							{#each pageLayout.horairesFields as field (field.key)}
								{@const id = fieldId(p._id, 'text', field.key)}
								<label class="flex flex-col gap-1">
									<span class="form-label flex items-center gap-2 text-base">
										{humanize(field.key)}
										{@render saveBadge(id)}
									</span>
									{@render textControl(p, field.key, false)}
								</label>
							{/each}
						</div>
					</div>
				{/if}

				<!-- Grouped Tarifs disclaimer -->
				{#if pageLayout.disclaimerFields.length > 0}
					<div class="flex flex-col gap-3 rounded-xl border border-gray-200 bg-gray-50 p-4">
						<h3 class="text-sm font-bold uppercase tracking-wide text-oxford">
							Encadré d’information tarifs
						</h3>
						<div class="grid gap-3 sm:grid-cols-2">
							{#each pageLayout.disclaimerFields as field (field.key)}
								{@const id = fieldId(p._id, 'text', field.key)}
								{@const fullWidth =
									field.key === 'pricing-disclaimer-title' ||
									field.key === 'pricing-disclaimer-note'}
								<label class="flex flex-col gap-1 {fullWidth ? 'sm:col-span-2' : ''}">
									<span class="form-label flex items-center gap-2 text-base">
										{humanize(field.key)}
										{@render saveBadge(id)}
									</span>
									{@render textControl(p, field.key, !isShort(field.key))}
								</label>
							{/each}
						</div>
					</div>
				{/if}

				<!-- Standalone pictures (1 column or responsive 3-col grid) -->
				{#if pageLayout.pictureFields.length > 0}
					<div class="flex flex-col gap-3">
						{#if pageLayout.pictureFields.length > 1}
							<h3 class="text-sm font-bold uppercase tracking-wide text-oxford">
								Images de la page
							</h3>
						{/if}
						<div
							class="grid gap-4 {pageLayout.pictureFields.length > 1
								? 'sm:grid-cols-2 xl:grid-cols-3'
								: 'sm:max-w-sm'}"
						>
							{#each pageLayout.pictureFields as field (field.key)}
								{@const id = fieldId(p._id, 'picture', field.key)}
								<div class="flex flex-col gap-1.5 rounded-xl border border-gray-200 bg-gray-50 p-3">
									<span class="form-label flex items-center gap-2 text-base">
										{humanize(field.key)}
										{@render saveBadge(id)}
									</span>
									{@render pictureControl(p, field.key)}
								</div>
							{/each}
						</div>
					</div>
				{/if}

				<!-- Repeated sections -->
				{#each pageLayout.repeatedSections as section (section.key)}
					{#if !section.hasText}
						<!-- Repeated images only: render as a gallery grid -->
						<div class="flex flex-col gap-3">
							<h3 class="text-sm font-bold uppercase tracking-wide text-oxford">
								{sectionLabel(section.key)} ({section.items.length})
							</h3>
							<div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
								{#each section.items as item (item.key)}
									{#each item.fields as field (field.key)}
										{@const id = fieldId(p._id, 'picture', field.key)}
										<div
											class="flex flex-col gap-1.5 rounded-xl border border-gray-200 bg-gray-50 p-3"
										>
											<div class="flex items-center justify-between gap-2">
												<span class="form-label flex items-center gap-2 text-base">
													{item.number ? `#${item.number}` : humanize(field.key)}
													{@render saveBadge(id)}
												</span>
												<div class="flex items-center gap-1">
													{@render moveControls(p, section, item)}
													{@render removeButton(p, item)}
												</div>
											</div>
											{@render pictureControl(p, field.key)}
										</div>
									{/each}
								{/each}
							</div>
							{@render addButton(p, section)}
						</div>
					{:else}
						<!-- Repeated items with text: one row per item -->
						<div class="flex flex-col gap-3">
							<h3 class="text-sm font-bold uppercase tracking-wide text-oxford">
								{sectionLabel(section.key)} ({section.items.length})
							</h3>
							<div class="flex flex-col gap-3">
								{#each section.items as item (item.key)}
									{@render itemRow(p, section, item)}
								{/each}
							</div>
							{@render addButton(p, section)}
						</div>
					{/if}
				{/each}

				<!-- Collapsible SEO block at bottom -->
				{#if pageLayout.seoField}
					{@const seoKey = pageLayout.seoField.key}
					{@const seoId = fieldId(p._id, 'text', seoKey)}
					{@const seoVal = valueOf(p, 'text', seoKey) ?? ''}
					<details class="rounded-xl border border-gray-300 bg-gray-50">
						<summary
							class="flex cursor-pointer select-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-oxford"
						>
							<span class="flex items-center gap-2">
								<span>Référencement Google (SEO)</span>
								{@render saveBadge(seoId)}
							</span>
							<span class="text-xs font-medium text-gray-700">
								{seoVal.length} / 160 car. conseillés
							</span>
						</summary>
						<div class="border-t border-gray-200 px-4 py-4">
							<p class="mb-2 text-xs text-gray-700">
								Ce texte apparaît dans les résultats Google et lors du partage du lien sur les
								réseaux sociaux.
							</p>
							{@render textControl(p, seoKey, true)}
						</div>
					</details>
				{/if}
			</section>
		{/if}
	</div>
</div>

{#if picker}
	{@const uploadingId = fieldId(picker.pageId, 'picture', picker.key)}
	<div class="fixed inset-0 z-50 flex items-center justify-center p-4">
		<button class="absolute inset-0 bg-black/50" aria-label="Fermer" onclick={closePicker}></button>
		<div
			class="relative flex max-h-[85vh] w-full max-w-3xl flex-col gap-4 overflow-hidden rounded-2xl bg-white p-5 shadow-xl"
		>
			<div class="flex items-center gap-3">
				<h3 class="shrink-0 text-lg font-bold text-oxford">Choisir une image</h3>
				<input
					type="text"
					placeholder="Rechercher…"
					class="form-input py-1"
					bind:value={pickerSearch}
				/>
				<button
					type="button"
					class="ml-auto text-3xl leading-none text-gray-600 hover:text-oxford"
					aria-label="Fermer"
					onclick={closePicker}
				>
					×
				</button>
			</div>

			<label
				class="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-gray-400 px-4 py-3 text-sm font-semibold text-oxford transition hover:border-sunray hover:bg-amber-50/50"
			>
				{#if uploading[uploadingId]}
					Import en cours…
				{:else}
					+ Importer une image (ou collez avec Ctrl+V)
				{/if}
				<input
					type="file"
					accept={ACCEPTED_IMAGE_INPUT}
					class="hidden"
					disabled={uploading[uploadingId]}
					onchange={onFileChange}
				/>
			</label>

			{#if pickerError}
				<p
					role="alert"
					class="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-medium text-red-800"
				>
					{pickerError}
				</p>
			{/if}

			<div class="grid grid-cols-2 gap-3 overflow-y-auto sm:grid-cols-3 md:grid-cols-4">
				<button
					type="button"
					class="flex h-24 items-center justify-center rounded-lg border border-gray-300 bg-gray-50 text-sm font-medium text-gray-700 transition hover:border-sunray hover:text-oxford"
					onclick={() => choosePicture('')}
				>
					Aucune
				</button>
				{#each filteredPhotos as photo (photo._id)}
					<button
						type="button"
						class="rounded-lg border border-gray-200 transition hover:border-sunray"
						onclick={() => choosePicture(photo._id)}
					>
						<Picture
							picture={photo}
							fill
							sizes="(max-width: 640px) 45vw, 180px"
							class="block h-24 w-full rounded-t-lg object-contain"
						/>
						<span class="block truncate p-1 text-xs text-gray-600">{photo.name}</span>
					</button>
				{/each}
			</div>
		</div>
	</div>
{/if}
