import { NotImplementedException } from "../../../../shared/exceptions/not-implemented.exception";
import type { Brand } from "../../domain/types/brand";

export default class ResolveBrandUseCase {
  async execute({ slug }: { slug: string }): Promise<Brand> {
    throw new NotImplementedException(`Resolving the brand "${slug}"`);
  }
}
