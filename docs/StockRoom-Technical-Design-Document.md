# StockRoom Phase 1 — Technical Design Document

**Project:** StockRoom Inventory Core  
**Client:** Zenmark Digital  
**Document:** Database Schema & Immutable Movement Ledger Design  
**Version:** 1.0  
**Status:** Proposed Design

---

## 1. Main Database Tables

| Table     | Description                                         |
| --------- | --------------------------------------------------- |
| Companies | Stores each company's information.                  |
| Sites     | Stores company branches, stores and central stores. |
| Locations | Stores locations within each site.                  |
| Staff     | Stores employees, roles and company associations.   |
| Items     | Stores company-specific products and variants.      |
| Movements | Stores immutable records of every stock change.     |

## 1. Project Overview

StockRoom is a multi-company inventory management system designed to track products, stock movements, serial-tracked units, store transfers, receiving, and stock counts.

The system will ensure that every stock change is recorded and traceable.

### Technology Stack

- Frontend: React 18 + TypeScript
- Backend: Node.js 22
- Database: PostgreSQL
- ORM: Prisma
- Cache and Queue: Redis + BullMQ
- Real-time Updates: Socket.io
- Deployment: Docker and Render

## 2. System Design Principles

The system will follow these principles:

1. Multi-company architecture.
2. Company-level data isolation.
3. Immutable stock movement records.
4. Stock derived from recorded movements.
5. Complete audit history.
6. Serial-level tracking for applicable products.
7. Validation of all inventory operations.

## 3. Database Schema Design

### 3.1 Organisation & Access Management

| Entity      | Purpose                                 |
| ----------- | --------------------------------------- |
| Company     | Stores company information              |
| User        | Stores user accounts                    |
| CompanyUser | Connects users with companies and roles |
| Site        | Represents stores and central stores    |
| Location    | Represents locations within sites       |
| UserSite    | Defines user access to sites            |

### 3.2 Item & Inventory Management

| Entity            | Purpose                                 |
| ----------------- | --------------------------------------- |
| Item              | Stores product information              |
| ItemVariant       | Stores product variants and codes       |
| SerialUnit        | Tracks individual serial-numbered units |
| PurchaseOrder     | Stores purchase orders                  |
| PurchaseOrderLine | Stores ordered products and quantities  |
| GoodsReceipt      | Records received goods                  |
| GoodsReceiptLine  | Records received quantities             |

### 3.3 Stock Operations

| Entity                  | Purpose                              |
| ----------------------- | ------------------------------------ |
| StockMovement           | Immutable inventory movement history |
| StockTransfer           | Records inter-site transfers         |
| TransferLine            | Records items included in transfers  |
| StockCount              | Records physical stock counts        |
| StockCountLine          | Records counted quantities           |
| StockAdjustmentApproval | Records adjustment approvals         |
| StockImportJob          | Tracks background import jobs        |
| StockImportRow          | Stores row-level import results      |

### 3.4 Company Data Isolation

Every company-owned record must be associated with a `companyId`.

All backend queries must validate the authenticated user's company access. The system must not trust a company ID supplied only by the frontend.

Database constraints and automated tests should prevent cross-company data access.

## 4. Immutable Stock Movement Ledger

The StockMovement entity will be the source of truth for inventory changes.

Every stock-changing operation must create a movement record.

### Movement Record Fields

| Field                  | Description                          |
| ---------------------- | ------------------------------------ |
| id                     | Unique movement identifier           |
| companyId              | Owning company                       |
| itemId / itemVariantId | Product reference                    |
| siteId / locationId    | Relevant stock location              |
| serialUnitId           | Serial-tracked unit, when applicable |
| movementType           | Type of inventory operation          |
| quantity               | Movement quantity                    |
| actorId                | User responsible                     |
| referenceId            | Related transaction                  |
| createdAt              | Movement timestamp                   |

### Ledger Rules

1. Existing movement records cannot be edited or deleted through normal application operations.
2. Corrections must create new corrective or reversal movements.
3. Every movement must record its actor and timestamp.
4. Stock balances must be calculated from movements.
5. Movement creation and related business operations must be transaction-safe.
6. Appropriate database permissions and constraints must protect ledger integrity.

### Stock Calculation

Stock balances are derived from movement records.

**Stock on hand = Sum of signed stock movements for the relevant item and location.**

In-transit quantities must be tracked separately so that dispatched stock is not incorrectly counted as available at either site.

## 5. Stock Transfer Workflow

All transfers follow a two-step process.

**Step 1 — Dispatch**

- Validate source stock.
- Record dispatch.
- Reduce source available stock.
- Record stock in transit.

**Step 2 — Receive**

- Validate the dispatched transfer.
- Record receipt at destination.
- Remove the quantity from in-transit stock.
- Increase destination stock.

A transfer cannot be received before dispatch.

### Location Rules

- Stores in the same city may transfer directly.
- Lucknow-to-Kanpur and Kanpur-to-Lucknow transfers must go through the Central Store.
- Each leg of a multi-site transfer must have its own dispatch and receive process.

## 6. Serial Number Tracking

Televisions and other designated serial-tracked products must be tracked individually.

### Serial Unit States

- TO_BE_CAPTURED
- AVAILABLE
- IN_TRANSIT
- DEMO
- SOLD
- FAULTY
- SERVICE

Each serial-tracked unit must have a valid current location and state according to the operation being performed.

Units with missing serial numbers must be registered as `TO_BE_CAPTURED`.

Such units cannot be sold or transferred until their serial numbers are captured.

A daily report must show the number of units awaiting serial capture.

## 7. Client-Specific Business Rules

### Demo Units

- One demo unit per model per normal store.
- Two demo units per model at Hazratganj flagship.
- Accessories cannot have demo units.
- Demo units cannot be sold as new.

### Sales

- Television sales require scanning the serial number.
- The bill number must be recorded.
- Accessories require daily quantity uploads at store closing.

### Replacement Warranty

- A replacement unit retains the original unit's brand purchase date for warranty purposes.
- The DOA clock does not restart.

### Faulty Units

Faulty units must be tracked through their service lifecycle and must not be treated as available sale stock.

## 8. Stock Count & Adjustment Approval

The system will compare physical counts with calculated stock balances.

Any difference must be submitted for approval before an adjustment movement is created.

Approved adjustments must be recorded as new immutable movements.

## 9. Data Import Architecture

Client inventory data will be processed as a background job.

The import process must:

1. Validate each row.
2. Identify invalid or incomplete data.
3. Record successfully loaded rows.
4. Record corrected rows.
5. Record rejected rows with reasons.
6. Produce a complete row-level import report.

Repeated imports must be designed to avoid duplicate inventory records and produce consistent results.

## 10. Security & Data Integrity

- Company-level access validation.
- Role-based permissions.
- Site-level access validation.
- Immutable movement history.
- Transaction-safe stock operations.
- Validation against negative or unavailable stock.
- Automated tests for cross-company access.
- Audit trail for inventory-changing operations.

## 11. Acceptance Criteria

The design must support the following acceptance requirements:

1. A user from one company cannot read another company's stock.
2. Fifty parallel entries on one item must leave stock equal to the sum of recorded movements.
3. Repeated client data imports must produce consistent results and a complete row report.
4. Client-specific business rules must pass.
5. The client walkthrough must pass.
6. Each team member must be able to present and modify their assigned module.

## 12. Conclusion

This design establishes a company-scoped inventory architecture with an immutable movement ledger.

It provides the foundation for reliable stock calculations, serial-level tracking, controlled transfers, stock count approvals, and client-specific inventory workflows.
