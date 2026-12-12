export interface Capacity {
  capacity: number;
  occupiedSlots: number;
  reservedSlots: number;
}

export function freeSlots(c: Capacity): number {
  return c.capacity - c.occupiedSlots - c.reservedSlots;
}

export function assertCapacityInvariant(c: Capacity): void {
  if (c.occupiedSlots < 0 || c.reservedSlots < 0 || c.occupiedSlots + c.reservedSlots > c.capacity) {
    throw new Error("Capacity invariant violated: occupied + reserved must be within 0..capacity");
  }
}

/** Pure transition used inside a Firestore transaction; throws when no space. */
export function reserveSlots(c: Capacity, n: number): Capacity {
  if (!Number.isInteger(n) || n <= 0) throw new Error("Invalid slot count");
  if (freeSlots(c) < n) throw new Error("Not enough free slots");
  return { ...c, reservedSlots: c.reservedSlots + n };
}

export function confirmReservation(c: Capacity, n: number): Capacity {
  if (c.reservedSlots < n) throw new Error("Reservation not found");
  return { ...c, reservedSlots: c.reservedSlots - n, occupiedSlots: c.occupiedSlots + n };
}

export function releaseReservation(c: Capacity, n: number): Capacity {
  if (c.reservedSlots < n) throw new Error("Reservation not found");
  return { ...c, reservedSlots: c.reservedSlots - n };
}
