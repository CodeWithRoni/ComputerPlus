// GearGrid's own API, served by backend/postgres/server.js on the same domain as the site.
// Set VITE_API_URL only when the API lives somewhere else.
export const API_URL = import.meta.env.VITE_API_URL || '/api';
export const IMAGE_BASE = import.meta.env.VITE_IMAGE_BASE || '';
