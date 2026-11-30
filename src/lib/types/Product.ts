import type { Picture } from './Picture';
import type { Timestamps } from './Timestamps';

export interface Product extends Timestamps {
	_id: string;
	name: string;
	description: string;
	price: number;
	kind: ProductKind;
	state: 'draft' | 'published';
	stock: number;

	photos: Picture[];

	// Shipping configuration
	shippingPrice: number;
	canGroupShipping: boolean;
}

export const PRODUCT_KINDS = ['armchair', 'cushion', 'chair', 'couch', 'tufting'] as const;
export type ProductKind = (typeof PRODUCT_KINDS)[number];

export const PRODUCT_KIND_LABELS: Record<ProductKind, string> = {
	armchair: 'Fauteuil',
	chair: 'Chaise',
	couch: 'Canapé',
	cushion: 'Coussin',
	tufting: 'Tufting',
};

export function getProductKindLabel(kind: string): string {
	return PRODUCT_KIND_LABELS[kind as ProductKind] ?? kind;
}
