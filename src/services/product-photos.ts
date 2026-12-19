export const productPhotosChanged='venprox-product-photos';
export function refreshProductPhotos(){window.dispatchEvent(new Event(productPhotosChanged));}
