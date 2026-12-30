import { randomUUID } from "node:crypto";
import type { NewProduct, Product, Seller } from "@horeca/contracts";
import { DATABASE } from "@horeca/service-kit";
import { Inject, Injectable } from "@nestjs/common";
import type pg from "pg";

const SELECT = `
  select p.id, p.seller_id as "sellerId", s.name as "sellerName", p.name, p.unit, p.stock, p.tiers
  from products p join sellers s on s.id = p.seller_id`;

@Injectable()
export class Products {
  constructor(@Inject(DATABASE) private readonly database: pg.Pool) {}

  async sellers(): Promise<Seller[]> {
    return (await this.database.query<Seller>("select id, name from sellers order by name", [])).rows;
  }

  async list(): Promise<Product[]> {
    return (await this.database.query<Product>(`${SELECT} order by s.name, p.name, p.id`, [])).rows;
  }

  async byIds(ids: readonly string[]): Promise<Map<string, Product>> {
    const { rows } = await this.database.query<Product>(`${SELECT} where p.id = any($1::uuid[])`, [ids]);
    return new Map(rows.map((product) => [product.id, product]));
  }

  /** Returns undefined when the seller does not exist. */
  async add({ sellerId, name, unit, stock, tiers }: NewProduct): Promise<Product | undefined> {
    const id = randomUUID();
    await this.database.query(
      `insert into products (id, seller_id, name, unit, stock, tiers)
       select $1, s.id, $3, $4, $5, $6 from sellers s where s.id = $2`,
      [id, sellerId, name, unit, stock, JSON.stringify(tiers)],
    );
    return (await this.byIds([id])).get(id);
  }

  /** Adds to the stock instead of setting it, so it cannot undo a reservation made meanwhile. */
  async restock(id: string, quantity: number): Promise<Product | undefined> {
    await this.database.query("update products set stock = stock + $2 where id = $1", [id, quantity]);
    return (await this.byIds([id])).get(id);
  }
}
