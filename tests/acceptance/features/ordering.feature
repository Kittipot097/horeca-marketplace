Feature: Ordering from several sellers
  A kitchen fills one cart from several sellers and sends one order.
  Each seller's part succeeds or fails by itself.

  Background:
    Given "Golden Grain Trading" sells "rice" with 100 in stock:
      | from | baht each |
      | 1    | 180       |
      | 10   | 165       |
    And "Riverside Farm" sells "eggs" with 8 in stock:
      | from | baht each |
      | 1    | 155       |

  Scenario: Buying more lowers the price of every unit
    When the buyer orders 10 "rice"
    Then the order becomes "confirmed"
    And the buyer owes 1650 baht
    And 90 "rice" are left in stock

  Scenario: One order is split between sellers
    When the buyer orders 2 "rice" and 3 "eggs"
    Then the order becomes "confirmed"
    And the part from "Golden Grain Trading" is "confirmed"
    And the part from "Riverside Farm" is "confirmed"
    And the buyer owes 825 baht

  Scenario: One seller runs short and the other still delivers
    When the buyer orders 2 "rice" and 9 "eggs"
    Then the order becomes "partially_confirmed"
    And the part from "Riverside Farm" is "rejected"
    And the buyer owes 360 baht
    And 8 "eggs" are left in stock

  Scenario: Pressing the order button twice orders once
    When the buyer orders 5 "eggs"
    And the same request is sent again
    Then both answers are the same order
    And the order becomes "confirmed"
    And 3 "eggs" are left in stock

  Scenario: Ordering below the seller's minimum
    Given "Golden Grain Trading" sells "flour" with 100 in stock:
      | from | baht each |
      | 10   | 38        |
    When the buyer orders 9 "flour"
    Then the order is refused because the minimum for "flour" is 10
