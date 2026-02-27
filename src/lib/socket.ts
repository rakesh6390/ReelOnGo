import { io, Socket } from "socket.io-client";
import { apiBaseUrl } from "../state/auth";

export type ChatSocket = Socket;

export function connectSocket(token: string | null) {
  return io(apiBaseUrl, {
    transports: ["websocket"],
    withCredentials: true,
    auth: token ? { token } : undefined
  });
}

