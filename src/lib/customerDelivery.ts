import type { Client, ClientAddress, DeliveryAddressType, ExcursionVehicleType } from '../types';

export const EXCURSION_OPERATIONAL_FEE = 10;
export const EXCURSION_OPERATIONAL_FEE_CATEGORY = 'Frete / Envio';
export const EXCURSION_OPERATIONAL_FEE_DESCRIPTION = 'Taxa de Entrega em Excursão';

export function normalizeExcursionVehicleType(
  vehicleType?: ExcursionVehicleType
): 'onibus' | 'van' {
  return vehicleType === 'van' ? 'van' : 'onibus';
}

export function getExcursionVehicleLabel(vehicleType?: ExcursionVehicleType): string {
  return vehicleType === 'van' ? 'Van' : 'Ônibus';
}

export function resolveAddressDeliveryType(addr?: Partial<ClientAddress>): DeliveryAddressType {
  if (addr?.deliveryType === 'excursao' || addr?.deliveryType === 'endereco') {
    return addr.deliveryType;
  }
  const labelLower = (addr?.label || '').toLowerCase();
  if (
    labelLower.includes('excurs') ||
    labelLower.includes('ônibus') ||
    labelLower.includes('onibus') ||
    labelLower === 'van' ||
    addr?.excursionName ||
    addr?.excursionSector ||
    addr?.excursionSpot ||
    addr?.excursionVehicleType
  ) {
    return 'excursao';
  }
  return 'endereco';
}

export function isExcursionDeliveryLocation(text?: string | null): boolean {
  if (!text) return false;
  const normalized = text.trim();
  if (!normalized) return false;
  return /excurs[aã]o|ônibus|onibus/i.test(normalized) || /^\s*van\s*[:(]/i.test(normalized);
}

export function isClientExcursionDelivery(client?: Partial<Client> | null): boolean {
  if (!client) return false;
  if (Array.isArray(client.addresses) && client.addresses.length > 0) {
    const primary = client.addresses.find((a) => a.isDefault) || client.addresses[0];
    return resolveAddressDeliveryType(primary) === 'excursao';
  }
  return isExcursionDeliveryLocation(client.deliveryLocation);
}

export function validateCustomerAddresses(addresses: ClientAddress[]): string | null {
  for (let i = 0; i < addresses.length; i += 1) {
    const addr = addresses[i];
    const type = resolveAddressDeliveryType(addr);
    if (type === 'excursao') {
      if (!addr.excursionVehicleType) {
        return `Marque se a entrega ${i + 1} é Ônibus ou Van.`;
      }
      if (!(addr.excursionName || '').trim()) {
        const vehicleLabel = getExcursionVehicleLabel(addr.excursionVehicleType);
        return `Informe o Nome da Excursão (${vehicleLabel}) no local de entrega ${i + 1}.`;
      }
    } else {
      if (!(addr.street || '').trim()) {
        return `Informe a Rua / Avenida no local de entrega ${i + 1}.`;
      }
      if (!(addr.number || '').trim()) {
        return `Informe o Número no local de entrega ${i + 1}.`;
      }
      if (!(addr.city || '').trim()) {
        return `Informe a Cidade no local de entrega ${i + 1}.`;
      }
    }
  }
  return null;
}

export function normalizeCustomerAddresses(
  addresses: ClientAddress[],
  primaryCity: string,
  primaryState: string
): ClientAddress[] {
  return addresses.map((a) => {
    const type = resolveAddressDeliveryType(a);
    if (type === 'excursao') {
      const vehicleType = normalizeExcursionVehicleType(a.excursionVehicleType);
      const vehicleLabel = getExcursionVehicleLabel(vehicleType);
      const excName = (a.excursionName || '').trim();
      const excSector = (a.excursionSector || '').trim();
      const excSpot = (a.excursionSpot || '').trim();
      const combinedLoc = [
        excSector ? `Setor ${excSector}` : '',
        excSpot ? `Vaga ${excSpot}` : '',
      ]
        .filter(Boolean)
        .join(' • ');

      return {
        ...a,
        deliveryType: 'excursao',
        label: `Excursão (${vehicleLabel})`,
        excursionVehicleType: vehicleType,
        excursionName: excName,
        excursionSector: excSector || undefined,
        excursionSpot: excSpot || undefined,
        excursionLocation: combinedLoc || undefined,
        street: excName || `Excursão (${vehicleLabel})`,
        number: combinedLoc || vehicleLabel,
        city: (a.city || '').trim() || primaryCity,
        state: (a.state || '').trim() || primaryState,
      };
    }

    return {
      ...a,
      deliveryType: 'endereco',
      label: 'Endereço',
      street: (a.street || '').trim() || 'Rua não informada',
      number: (a.number || '').trim() || 'S/N',
      city: (a.city || '').trim() || primaryCity,
      state: (a.state || '').trim() || primaryState,
    };
  });
}

export function formatPrimaryDeliveryLocation(primaryAddr?: ClientAddress): string {
  if (!primaryAddr) return 'Rua, S/N';
  if (resolveAddressDeliveryType(primaryAddr) === 'excursao') {
    const vehicleLabel = getExcursionVehicleLabel(primaryAddr.excursionVehicleType);
    return [
      `Excursão (${vehicleLabel}): ${primaryAddr.excursionName || primaryAddr.street}`,
      primaryAddr.excursionSector ? `Setor: ${primaryAddr.excursionSector}` : '',
      primaryAddr.excursionSpot ? `Vaga: ${primaryAddr.excursionSpot}` : '',
    ]
      .filter(Boolean)
      .join(' • ');
  }
  return `${primaryAddr.street || 'Rua'}, ${primaryAddr.number || 'S/N'}`;
}
