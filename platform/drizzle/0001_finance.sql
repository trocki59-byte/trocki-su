CREATE TABLE finance_suppliers (tenant_id TEXT NOT NULL REFERENCES tenants(id), id TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, brands TEXT NOT NULL, PRIMARY KEY(tenant_id,id));
--> statement-breakpoint
CREATE TABLE finance_accounts (tenant_id TEXT NOT NULL REFERENCES tenants(id), id TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,name));
--> statement-breakpoint
CREATE TABLE finance_invoices (tenant_id TEXT NOT NULL REFERENCES tenants(id), id TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('purchase','sale')), supplier_id TEXT, customer_id TEXT, order_id TEXT, number TEXT NOT NULL, party_name TEXT NOT NULL, issued TEXT NOT NULL, net INTEGER NOT NULL, total INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','posted')), PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,kind,supplier_id,number), UNIQUE(tenant_id,kind,customer_id,number), UNIQUE(tenant_id,order_id), FOREIGN KEY(tenant_id,supplier_id) REFERENCES finance_suppliers(tenant_id,id), FOREIGN KEY(tenant_id,customer_id) REFERENCES customers(tenant_id,id), FOREIGN KEY(tenant_id,order_id) REFERENCES orders(tenant_id,id), CHECK((kind='purchase' AND supplier_id IS NOT NULL AND customer_id IS NULL AND order_id IS NULL) OR (kind='sale' AND supplier_id IS NULL AND customer_id IS NOT NULL)));
--> statement-breakpoint
CREATE TABLE finance_lines (tenant_id TEXT NOT NULL, invoice_id TEXT NOT NULL, product_id TEXT NOT NULL, name TEXT NOT NULL, qty INTEGER NOT NULL CHECK(qty>0), price INTEGER NOT NULL CHECK(price>=0), discounts TEXT NOT NULL, vat INTEGER NOT NULL, net INTEGER NOT NULL, total INTEGER NOT NULL, PRIMARY KEY(tenant_id,invoice_id,product_id), FOREIGN KEY(tenant_id,invoice_id) REFERENCES finance_invoices(tenant_id,id), FOREIGN KEY(tenant_id,product_id) REFERENCES products(tenant_id,id));
--> statement-breakpoint
CREATE TRIGGER finance_post_stock AFTER UPDATE OF status ON finance_invoices
WHEN NEW.status='posted' AND OLD.status='draft' AND NEW.order_id IS NULL
BEGIN
  UPDATE products SET stock=stock+(CASE NEW.kind WHEN 'purchase' THEN 1 ELSE -1 END)*(SELECT qty FROM finance_lines l WHERE l.tenant_id=NEW.tenant_id AND l.invoice_id=NEW.id AND l.product_id=products.id),version=version+1
  WHERE tenant_id=NEW.tenant_id AND id IN (SELECT product_id FROM finance_lines WHERE tenant_id=NEW.tenant_id AND invoice_id=NEW.id);
END;
--> statement-breakpoint
CREATE TABLE finance_movements (tenant_id TEXT NOT NULL REFERENCES tenants(id), id TEXT NOT NULL, request_id TEXT NOT NULL, invoice_id TEXT, order_id TEXT, account_id TEXT, direction TEXT NOT NULL CHECK(direction IN ('in','out')), method TEXT NOT NULL CHECK(method IN ('Nakit','Kart','Havale')), amount INTEGER NOT NULL CHECK(amount>0), note TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,request_id), UNIQUE(tenant_id,order_id), FOREIGN KEY(tenant_id,invoice_id) REFERENCES finance_invoices(tenant_id,id), FOREIGN KEY(tenant_id,order_id) REFERENCES orders(tenant_id,id), FOREIGN KEY(tenant_id,account_id) REFERENCES finance_accounts(tenant_id,id), CHECK((method='Havale')=(account_id IS NOT NULL)));
--> statement-breakpoint
CREATE TRIGGER finance_guard_movement BEFORE INSERT ON finance_movements
BEGIN
 SELECT CASE WHEN NEW.invoice_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM finance_invoices i WHERE i.tenant_id=NEW.tenant_id AND i.id=NEW.invoice_id AND i.status='posted' AND NEW.order_id IS i.order_id AND NEW.direction=(CASE i.kind WHEN 'sale' THEN 'in' ELSE 'out' END) AND NEW.amount <= i.total-COALESCE((SELECT SUM(m.amount) FROM finance_movements m WHERE m.tenant_id=NEW.tenant_id AND m.invoice_id=NEW.invoice_id),0)) THEN RAISE(ABORT,'invalid_invoice_balance') END;
 SELECT CASE WHEN NEW.order_id IS NOT NULL AND (EXISTS(SELECT 1 FROM collections c WHERE c.tenant_id=NEW.tenant_id AND c.order_id=NEW.order_id) OR NOT EXISTS(SELECT 1 FROM orders o WHERE o.tenant_id=NEW.tenant_id AND o.id=NEW.order_id AND o.total=NEW.amount AND o.status='Teslim edildi')) THEN RAISE(ABORT,'invalid_order_collection') END;
END;
