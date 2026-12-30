// Serveur simulé : chaque test règle `server.push` et lit `server.calls`.
export const server = {
  calls: [],
  push: async (ops) => ({
    results: ops.map((o) => ({ client_operation_id: o.client_operation_id, status: 'SYNCED' })),
  }),
  pull: async () => ({ farm_id: 'farm-1', animals: [], tasks: [], batches: [] }),
};
export async function syncPush(ops) {
  server.calls.push(ops);
  return server.push(ops);
}
export async function syncPull() {
  return server.pull();
}
export async function fetchList() {
  return structuredClone(server.list ?? []);
}
