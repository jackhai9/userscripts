/** Stock and commodity perpetuals have their own contract type; every other perpetual is `PERPETUAL`. */
export const TRADIFI_CONTRACT_TYPE = 'TRADIFI_PERPETUAL';

/**
 * The basis endpoint names the wrong contract type with code -4104. The same query is answered with HTTP
 * 400 or 200 (both observed on 2026-12-17), so only the code in the body decides.
 */
export function isInvalidContractTypeAnswer(payload) {
  return payload?.code === -4104;
}
