// E:\smartprinter\client\src\services\api.js

import axios from "axios";

export const api = axios.create({
  baseURL: "/api",
  timeout: 120000,
});