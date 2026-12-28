import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import * as Arr from "effect/Array";
import * as Order from "effect/Order";

export interface ModelSlugItem {
  readonly slug: string;
}

export interface ProviderModelItem extends ModelSlugItem {
  readonly instanceId: ProviderInstanceId;
}

export function providerModelKey(instanceId: ProviderInstanceId, slug: string): string {
  return `${instanceId}:${slug}`;
}

function rankByValue(values: ReadonlyArray<string>): ReadonlyMap<string, number> {
  return new Map(Arr.map(values, (value, index) => [value, index] as const));
}

function toSet(
  values: ReadonlySet<string> | ReadonlyArray<string> | undefined,
): ReadonlySet<string> {
  return values instanceof Set ? values : new Set(values ?? []);
}

function byOptionalRank<T>(rank: (item: T) => number | undefined): Order.Order<T> {
  return Order.mapInput(Order.Number, (item: T) => rank(item) ?? Number.POSITIVE_INFINITY);
}

function byTrueFirst<T>(predicate: (item: T) => boolean): Order.Order<T> {
  return Order.mapInput(Order.flip(Order.Boolean), predicate);
}

export function sortModelsForProviderInstance<T extends ModelSlugItem>(
  models: ReadonlyArray<T>,
  options?: {
    readonly modelOrder?: ReadonlyArray<string>;
    readonly favoriteModels?: ReadonlySet<string> | ReadonlyArray<string>;
    readonly groupFavorites?: boolean;
  },
): T[] {
  const modelOrder = options?.modelOrder ?? [];
  const favoriteModels = toSet(options?.favoriteModels);
  const orderBySlug = rankByValue(modelOrder);
  const originalOrder = rankByValue(Arr.map(models, (model) => model.slug));
  const orders: Array<Order.Order<T>> = [
    ...(options?.groupFavorites === true
      ? [byTrueFirst<T>((model) => favoriteModels.has(model.slug))]
      : []),
    byOptionalRank((model) => orderBySlug.get(model.slug)),
    byOptionalRank((model) => originalOrder.get(model.slug)),
  ];

  return Arr.sort(models, Order.combineAll(orders));
}

export function sortProviderModelItems<T extends ProviderModelItem>(
  items: ReadonlyArray<T>,
  options?: {
    readonly favoriteModelKeys?: ReadonlySet<string> | ReadonlyArray<string>;
    readonly groupFavorites?: boolean;
    readonly instanceOrder?: ReadonlyArray<ProviderInstanceId>;
  },
): T[] {
  const favoriteModelKeys = toSet(options?.favoriteModelKeys);
  const instanceOrder = new Map(
    Arr.map(options?.instanceOrder ?? [], (instanceId, index) => [instanceId, index] as const),
  );
  const originalOrder = rankByValue(
    Arr.map(items, (item) => providerModelKey(item.instanceId, item.slug)),
  );
  const orders: Array<Order.Order<T>> = [
    ...(options?.groupFavorites === true
      ? [
          byTrueFirst<T>((item) =>
            favoriteModelKeys.has(providerModelKey(item.instanceId, item.slug)),
          ),
        ]
      : []),
    byOptionalRank((item) => instanceOrder.get(item.instanceId)),
    byOptionalRank((item) => originalOrder.get(providerModelKey(item.instanceId, item.slug))),
  ];

  return Arr.sort(items, Order.combineAll(orders));
}

const MODEL_VERSION = /(?<![\w.])\d+(?:\.\d+)*(?![\w.])/g;

function readModelVersion(name: string) {
  const [version, ...others] = name.match(MODEL_VERSION) ?? [];
  if (version === undefined || others.length > 0) return null;
  return { family: name.replace(version, "#"), parts: version.split(".").map(Number) };
}

const byVersion = Order.Array(Order.Number);

/** Keys of models whose name differs from a newer one, on the same backend, only by its version. */
export function supersededModelKeys(
  models: ReadonlyArray<
    ProviderModelItem & { readonly name: string; readonly subProvider?: string | undefined }
  >,
): ReadonlySet<string> {
  const versioned = models.flatMap((model) => {
    const version = readModelVersion(model.name);
    if (!version) return [];
    const family = JSON.stringify([model.instanceId, model.subProvider, version.family]);
    return [{ key: providerModelKey(model.instanceId, model.slug), family, parts: version.parts }];
  });
  const newestByFamily = new Map<string, ReadonlyArray<number>>();
  for (const { family, parts } of versioned) {
    const newest = newestByFamily.get(family);
    if (!newest || byVersion(parts, newest) > 0) newestByFamily.set(family, parts);
  }
  return new Set(
    versioned
      .filter(({ family, parts }) => byVersion(parts, newestByFamily.get(family)!) < 0)
      .map(({ key }) => key),
  );
}
