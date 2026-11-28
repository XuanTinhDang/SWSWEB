import { api } from '../../api/client';

export const login = (username, password) => api('/auth/login', { method: 'POST', body: { username, password } });
export const getHealth = () => api('/health');
