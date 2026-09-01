"""Tests for pricing.calculate_final_price."""

import pytest

from pricing import calculate_final_price


class TestCalculateFinalPrice:
    """Test suite for the calculate_final_price function."""

    def test_no_discount_no_tax(self):
        """100 with 0 discount and 0 tax should return 100."""
        assert calculate_final_price(100, 0, 0) == 100.0

    def test_discount_only(self):
        """100 with 20 discount and 0 tax should return 80."""
        assert calculate_final_price(100, 20, 0) == 80.0

    def test_tax_only(self):
        """100 with 0 discount and 15 tax should return 115.

        This test exercises the add-tax path that the bug affects.
        """
        assert calculate_final_price(100, 0, 15) == 115.0

    def test_discount_and_tax(self):
        """100 with 20 discount and 15 tax should return 95.

        Combined operation: 100 - 20 + 15 = 95.
        """
        assert calculate_final_price(100, 20, 15) == 95.0

    def test_result_type_is_float(self):
        """The function should always return a float."""
        assert isinstance(calculate_final_price(100, 0, 0), float)

    def test_fractional_values(self):
        """Fractional values should be handled and rounded to 2 decimals."""
        # 99.99 - 9.99 + 5.55 = 95.55
        assert calculate_final_price(99.99, 9.99, 5.55) == 95.55

    def test_zero_price(self):
        """A zero price with discount and tax should return tax minus discount."""
        # 0 - 0 + 10 = 10
        assert calculate_final_price(0, 0, 10) == 10.0

    def test_negative_price_raises(self):
        """Negative price should raise ValueError."""
        with pytest.raises(ValueError, match="price cannot be negative"):
            calculate_final_price(-1, 0, 0)

    def test_negative_discount_raises(self):
        """Negative discount should raise ValueError."""
        with pytest.raises(ValueError, match="discount cannot be negative"):
            calculate_final_price(100, -5, 0)

    def test_negative_tax_raises(self):
        """Negative tax should raise ValueError."""
        with pytest.raises(ValueError, match="tax cannot be negative"):
            calculate_final_price(100, 0, -2)
