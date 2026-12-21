import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import { api, formatMoney, formatQty, plainNumber } from "../../api";
import FormPage from "../../components/FormPage";

// หน้าบันทึกรับของ เลือกใบสั่งซื้อ ของที่ค้างรับเติมเป็นบรรทัดให้เอง (จำนวนเท่ายอดค้าง) กรอกแค่ยอดเงิน
export default function GoodsReceiptFormPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [poId, setPoId] = useState(null);
  const openPos = useQuery({
    queryKey: ["purchase-orders", { status: "open" }],
    queryFn: () => api("/purchase-orders?status=open"),
  });
  // มีใบรอรับใบเดียว เลือกให้เลย ช่องเลือกโชว์อยู่ว่าใบไหน
  const pickedId = poId ?? (openPos.data?.length === 1 ? openPos.data[0].id : null);
  const po = openPos.data?.find((p) => p.id === pickedId);

  const { register, handleSubmit, control, watch } = useForm({ defaultValues: { items: [] } });
  const { fields, replace } = useFieldArray({ control, name: "items" });
  const items = watch("items");

  // เลือกใบแล้ว เติมของที่ยังค้างรับ จำนวนตั้งเท่ายอดค้าง (ปกติของมาครบ กรอกแค่ยอดเงิน)
  useEffect(() => {
    replace(
      (po?.items ?? [])
        .filter((i) => Number(i.qty_remaining) > 0)
        .map((i) => ({
          product_id: i.product_id,
          name: i.product_name,
          code: i.product_code,
          unit: i.unit,
          remaining: i.qty_remaining,
          qty: plainNumber(i.qty_remaining),
          cost_total: "",
        })),
    );
  }, [po, replace]);

  // ตัวเลขนี้แค่โชว์ระหว่างกรอก backend คิดใหม่เองตอนบันทึก
  const total = items.reduce((sum, it) => sum + Number(it.cost_total || 0), 0);

  const save = useMutation({
    mutationFn: (form) =>
      api("/goods-receipts", {
        method: "POST",
        body: {
          po_id: pickedId,
          items: form.items
            .filter((it) => Number(it.qty) > 0) // ใส่ 0 = ไม่มา ไม่ต้องส่ง
            .map((it) => ({ product_id: it.product_id, qty: it.qty, cost_total: it.cost_total || "0" })),
        },
      }),
    onSuccess: (gr) => {
      // รับของแล้ว ให้หน้ารับของ ใบสั่งซื้อ และสต็อกโหลดใหม่
      for (const group of ["goods-receipts", "purchase-orders", "products"]) {
        queryClient.invalidateQueries({ queryKey: [group] });
      }
      navigate(`/goods-receipts/${gr.id}`);
    },
  });

  return (
    <FormPage
      back="/goods-receipts"
      backLabel="รับของ"
      title="บันทึกรับของ"
      onSubmit={handleSubmit((form) => save.mutate(form))}
      error={save.error}
      bar={
        <>
          <div className="mr-auto">
            <div className="text-sm text-muted">{fields.length} รายการ · ต้นทุนรวม</div>
            <div className="num text-lg font-bold">{formatMoney(total)}</div>
          </div>
          <button className="btn btn-primary" disabled={save.isPending || fields.length === 0}>
            {save.isPending ? "กำลังบันทึก…" : "บันทึกรับของ"}
          </button>
        </>
      }
    >
      {openPos.error && <p className="field-error">{openPos.error.message}</p>}
      {openPos.data?.length === 0 ? (
        <p className="text-muted">ไม่มีใบสั่งซื้อที่รอรับของ</p>
      ) : (
        <label className="block">
          <span className="label">ใบสั่งซื้อ</span>
          <select
            className="input"
            required
            value={pickedId ?? ""}
            onChange={(e) => setPoId(Number(e.target.value))}
          >
            <option value="" disabled>
              {openPos.data ? "เลือกใบสั่งซื้อ" : "กำลังโหลด…"}
            </option>
            {openPos.data?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.display_number} · {p.supplier_name}
              </option>
            ))}
          </select>
        </label>
      )}

      {po && (
        <>
          {/* แบบเดียวกับหน้าสร้างใบสั่งซื้อ หัวคอลัมน์ครั้งเดียว มือถือชื่อขึ้นบรรทัดเอง ช่องกรอกชิดขวา */}
          <div className="card py-3">
            <div aria-hidden="true" className="flex gap-x-2 text-sm text-muted">
              <span className="flex-1">สินค้า</span>
              <span className="w-20 text-right">มาจริง</span>
              <span className="w-28 text-right">ยอดก่อน VAT</span>
            </div>
            <ol className="divide-y divide-line">
              {fields.map((field, i) => (
                <li key={field.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2">
                  <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">
                    <div className="font-medium">
                      {i + 1}. {field.name}
                    </div>
                    <div className="text-sm text-muted">
                      {field.code} · ค้างรับ {formatQty(field.remaining)} {field.unit}
                    </div>
                  </div>
                  <input
                    aria-label={`มาจริง ${field.name} (${field.unit})`}
                    className="input num ml-auto w-20 text-right"
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    max={field.remaining}
                    required
                    {...register(`items.${i}.qty`)}
                  />
                  <input
                    aria-label={`ยอดเงินก่อน VAT ${field.name} (บาท)`}
                    className="input num w-28 text-right"
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    required={Number(items[i]?.qty) > 0}
                    {...register(`items.${i}.cost_total`)}
                  />
                </li>
              ))}
            </ol>
          </div>
          <p className="text-sm text-muted">ของไม่มาใส่ 0 รับเพิ่มทีหลังได้ · บันทึกแล้วแก้ไม่ได้</p>
        </>
      )}
    </FormPage>
  );
}
