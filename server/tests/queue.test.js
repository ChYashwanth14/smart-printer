import test from "node:test";
import assert from "node:assert/strict";
import {decide,buildQueue} from "../controllers/ownerQueue.js";
const now=new Date("2026-12-17T10:00:00Z");
const apply=(action,orderStatus,paymentStatus="pending")=>decide({action,orderStatus,paymentStatus},now);
test("Only the expected sequence is allowed",()=>{
 assert.equal(apply("start","new").orderStatus,"printing");
 assert.equal(apply("ready","printing").orderStatus,"ready");
 assert.equal(apply("complete","new"),null);
 assert.equal(apply("start","ready"),null);
 assert.equal(apply("cancel","completed"),null);
});
test("Completion sets exactly 48 hours and preserves payment",()=>{
 for(const payment of ["pending","received"]){
  const result=apply("complete","ready",payment);
  assert.equal(result.expiresAt-now,172800000);
  assert.equal(result.completedAt,now);
  assert.equal(result.paymentStatus,undefined);
 }
});
test("Payment changes independently and once",()=>{
 assert.equal(apply("pay","completed").paymentStatus,"received");
 assert.equal(apply("pay","new").orderStatus,undefined);
 assert.equal(apply("pay","new","received"),null);
});
test("Cancellation ends access without reversing payment",()=>{
 const result=apply("cancel","printing","received");
 assert.equal(result.expiresAt,now);
 assert.equal(result.paymentStatus,undefined);
 assert.equal(apply("pay","cancelled"),null);
 assert.equal(apply("ready","cancelled"),null);
});
test("Search is literal and scoped to the logged-in shop",()=>{
 const pipeline=buildQueue("a",{shop:"b",q:"a.b"});
 assert.equal(pipeline[0].$match.shop,"a");
 const expr=pipeline[2].$facet.items[0].$match.$or[0].orderId;
 assert.ok(expr.test("A.B"));
 assert.ok(!expr.test("AxB"));
 assert.equal(buildQueue("a",{page:"0"}),null);
});
