import axios from 'axios';

export const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || '/api', withCredentials: true });
export const messageFor = error => error.response?.data?.message || 'EcoBridge could not reach the server. Please try again.';

export async function getData(path, params) {
  const response = await api.get(path, { params });
  return response.data.data;
}
