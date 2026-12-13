import axios from 'axios';

const configuredUrl = import.meta.env.VITE_API_URL?.trim().replace(/\/+$/, '') || '/api';
const baseURL = /^https?:\/\/[^/?#]+$/i.test(configuredUrl) ? configuredUrl + '/api' : configuredUrl;

export const api = axios.create({ baseURL, withCredentials: true });
export const messageFor = error => error.response?.data?.message || 'EcoBridge could not reach the server. Please try again.';

export async function getData(path, params) {
  const response = await api.get(path, { params });
  return response.data.data;
}
