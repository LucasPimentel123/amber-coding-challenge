import { NotImplementedException } from "../../../../shared/exceptions/not-implemented.exception";
import type { Brand } from "../../domain/types/brand";

export default class ListBrandsUseCase {
  async execute(): Promise<Brand[]> {
    throw new NotImplementedException("Listing brands");
  }
}
