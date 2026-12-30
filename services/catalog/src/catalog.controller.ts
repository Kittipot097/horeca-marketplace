import {
  id,
  type ItemProblem,
  newProduct,
  type NewProduct,
  type Product,
  type Quote,
  type QuotedLine,
  quoteRequest,
  restock,
  type Seller,
} from "@horeca/contracts";
import { ProblemException, Valid, WriteLimit } from "@horeca/service-kit";
import { Body, Controller, Get, HttpCode, Inject, Param, Post, UseGuards } from "@nestjs/common";
import type { z } from "zod";
import { priceFor } from "./domain/pricing.js";
import { Products } from "./infrastructure/products.js";

@Controller()
export class CatalogController {
  constructor(@Inject(Products) private readonly products: Products) {}

  @Get("sellers")
  sellers(): Promise<Seller[]> {
    return this.products.sellers();
  }

  @Get("products")
  list(): Promise<Product[]> {
    return this.products.list();
  }

  @Post("products")
  @UseGuards(WriteLimit)
  async add(@Body(new Valid(newProduct)) body: NewProduct): Promise<Product> {
    const added = await this.products.add(body);
    if (!added) throw new ProblemException(422, "unknown_seller", "There is no seller with this id");
    return added;
  }

  @Post("products/:id/restock")
  @UseGuards(WriteLimit)
  @HttpCode(200)
  async restock(
    @Param("id", new Valid(id)) productId: string,
    @Body(new Valid(restock)) { quantity }: z.infer<typeof restock>,
  ): Promise<Product> {
    const product = await this.products.restock(productId, quantity);
    if (!product) throw new ProblemException(404, "not_found", "There is no product with this id");
    return product;
  }

  /** Prices a cart. Stock is not promised here: only the reservation after ordering decides that. */
  @Post("quotes")
  @HttpCode(200)
  async quote(@Body(new Valid(quoteRequest)) { items }: z.infer<typeof quoteRequest>): Promise<Quote> {
    const products = await this.products.byIds(items.map((item) => item.productId));
    const lines: QuotedLine[] = [];
    const problems: ItemProblem[] = [];
    for (const { productId, quantity } of items) {
      const product = products.get(productId);
      if (!product) {
        problems.push({ productId, reason: "unknown_product" });
        continue;
      }
      const price = priceFor(product.tiers, quantity);
      if (price.ok) {
        const { name: productName, sellerId, sellerName } = product;
        lines.push({ productId, productName, sellerId, sellerName, quantity, unitPrice: price.unitPrice });
      } else if (price.reason === "below_minimum") {
        problems.push({ productId, reason: price.reason, minimum: price.minimum });
      } else {
        throw new ProblemException(400, "invalid_request", "A quantity must be a whole number above zero");
      }
    }
    return { lines, problems };
  }
}
