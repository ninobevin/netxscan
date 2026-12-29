/** Manufacturer name and address for each MAC address prefix, from the IEEE registry. */
declare module 'oui-data' {
  const manufacturers: Record<string, string>;
  export default manufacturers;
}
